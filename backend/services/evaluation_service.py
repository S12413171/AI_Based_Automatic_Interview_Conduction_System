import logging
import re
import threading
from datetime import datetime, timezone
from difflib import SequenceMatcher

import mysql.connector
import numpy as np

from utils.db import get_db_connection

logger = logging.getLogger(__name__)

MAX_MARKS_BY_DIFFICULTY = {"easy": 5, "medium": 10, "hard": 15}
PASS_MARK_FRACTION = 0.5
SENTENCE_MODEL_NAME = "all-MiniLM-L6-v2"

_model = None
_model_lock = threading.Lock()


def _utc_now_naive():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def _naive_utc(dt):
    if dt is None:
        return None
    if getattr(dt, "tzinfo", None) is not None:
        return dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


def get_sentence_model():
    """Lazy singleton SentenceTransformer — loaded once per process."""
    global _model
    if _model is None:
        with _model_lock:
            if _model is None:
                from sentence_transformers import SentenceTransformer

                _model = SentenceTransformer(SENTENCE_MODEL_NAME)
    return _model


def _max_marks(difficulty):
    return float(MAX_MARKS_BY_DIFFICULTY.get(difficulty, MAX_MARKS_BY_DIFFICULTY["medium"]))


def _normalize_ws(text):
    if text is None:
        return ""
    return re.sub(r"\s+", " ", str(text).strip()).lower()


def _keyword_overlap_score(keywords_raw, answer_text):
    if not keywords_raw or not str(keywords_raw).strip():
        return None
    parts = re.split(r"[,;\n]+|\s+", str(keywords_raw).lower())
    keys = {p.strip() for p in parts if p and p.strip()}
    if not keys:
        return None
    ans = (answer_text or "").lower()
    matched = sum(1 for k in keys if k in ans)
    return matched / len(keys)


def _batch_text_similarities(student_texts, reference_texts):
    """Return cosine similarities in [0, 1] for each pair (same length)."""
    model = get_sentence_model()
    emb_s = model.encode(
        student_texts,
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=False,
    )
    emb_r = model.encode(
        reference_texts,
        normalize_embeddings=True,
        convert_to_numpy=True,
        show_progress_bar=False,
    )
    sims = np.sum(emb_s * emb_r, axis=1)
    return np.clip(sims, 0.0, 1.0)


def _evaluate_text_row(similarity, keywords_raw, answer_text, max_marks):
    answer = (answer_text or "").strip()
    if not answer:
        return 0.0, 0.0, "No answer submitted."
    kw = _keyword_overlap_score(keywords_raw, answer_text)
    if kw is None:
        combined = float(similarity)
    else:
        # Give stronger weight to semantic correctness while still rewarding keyword coverage.
        combined = 0.8 * float(similarity) + 0.2 * float(kw)
    combined = min(1.0, max(0.0, combined))
    score = round(combined * max_marks, 4)
    if kw is None:
        feedback = (
            f"Semantic similarity {similarity:.2f} (no keywords configured). "
            f"Score {score:.2f}/{max_marks:.0f}."
        )
    else:
        feedback = (
            f"Similarity {similarity:.2f}, keyword match {kw:.2f}. "
            f"Score {score:.2f}/{max_marks:.0f}."
        )
    return score, float(similarity), feedback


def _evaluate_mcq(selected, correct_option, max_marks):
    sel = (selected or "").strip().upper()[:1] if selected else ""
    corr = (correct_option or "").strip().upper()[:1] if correct_option else ""
    if sel and sel == corr:
        return float(max_marks), 1.0, "Correct."
    return 0.0, 0.0, "Incorrect."


def _evaluate_coding(answer_text, expected_output, max_marks):
    s = _normalize_ws(answer_text)
    e = _normalize_ws(expected_output)
    if not s:
        return 0.0, 0.0, "No code/output submitted."
    if not e:
        return 0.0, 0.0, "No expected output configured."
    if s == e:
        return float(max_marks), 1.0, "Exact output match."
    if e in s:
        score = round(0.8 * max_marks, 4)
        return score, 0.8, "Expected output found within submitted result."
    ratio = SequenceMatcher(None, s, e).ratio()
    score = round(ratio * max_marks, 4)
    return score, float(ratio), f"Partial output match ({ratio:.0%})."


def _load_session_and_questions(cursor, user_id, interview_id, question_ids):
    cursor.execute(
        """
        SELECT id, user_id, interview_id, started_at, ends_at, status
        FROM interview_sessions
        WHERE user_id = %s AND interview_id = %s
        """,
        (user_id, interview_id),
    )
    session = cursor.fetchone()
    if not session or not session.get("started_at"):
        return None, None, "Interview session not found or not started", 404

    if session["status"] == "completed":
        return None, None, "Interview already submitted", 409

    now = _utc_now_naive()
    ends_at = _naive_utc(session.get("ends_at"))
    # Allow submission even if slightly over time - session expiry is handled separately
    # Only block if timer expired by more than 5 minutes (300 seconds) grace period
    if ends_at and (now - ends_at).total_seconds() > 300:
        return None, None, "Submission window has closed for this interview", 400

    if not question_ids:
        return None, None, "No questions in submission", 400

    placeholders = ", ".join(["%s"] * len(question_ids))
    cursor.execute(
        f"""
        SELECT
            q.id,
            q.question_text,
            q.question_type,
            q.difficulty,
            q.keywords,
            q.correct_answer,
            q.correct_option,
            q.expected_output
        FROM interview_questions iq
        INNER JOIN questions q ON q.id = iq.question_id
        WHERE iq.interview_id = %s AND q.id IN ({placeholders})
        """,
        (interview_id, *question_ids),
    )
    rows = cursor.fetchall()
    if len(rows) != len(set(question_ids)):
        return None, None, "One or more questions are not part of this interview", 400

    qmap = {r["id"]: r for r in rows}
    return session, qmap, None, None


def submit_interview_answers(user_id, interview_id, answers_payload):
    """
    answers_payload: list of dicts with question_id, optional answer_text, optional selected_option
    """
    connection = None
    cursor = None

    try:
        if not isinstance(answers_payload, list) or not answers_payload:
            return None, "answers must be a non-empty list", 400

        normalized = []
        seen_q = set()
        for item in answers_payload:
            if not isinstance(item, dict):
                return None, "Each answer must be an object", 400
            qid = item.get("question_id")
            if not isinstance(qid, int):
                return None, "question_id must be an integer for each answer", 400
            if qid in seen_q:
                return None, f"Duplicate question_id: {qid}", 400
            seen_q.add(qid)
            normalized.append(
                {
                    "question_id": qid,
                    "answer_text": item.get("answer_text"),
                    "selected_option": item.get("selected_option"),
                }
            )

        question_ids = [x["question_id"] for x in normalized]

        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        session, qmap, err, code = _load_session_and_questions(
            cursor, user_id, interview_id, question_ids
        )
        if err:
            return None, err, code

        text_indices = []
        student_chunks = []
        ref_chunks = []
        for idx, ans in enumerate(normalized):
            q = qmap[ans["question_id"]]
            if q["question_type"] == "text":
                ref = (q.get("correct_answer") or "").strip() or (q.get("question_text") or "")
                student_chunks.append((ans.get("answer_text") or "").strip() or " ")
                ref_chunks.append(ref.strip() or " ")
                text_indices.append(idx)

        text_sims = {}
        if text_indices:
            sims = _batch_text_similarities(student_chunks, ref_chunks)
            for j, idx in enumerate(text_indices):
                text_sims[idx] = float(sims[j])

        per_question = []
        total_score = 0.0

        for idx, ans in enumerate(normalized):
            q = qmap[ans["question_id"]]
            qtype = q["question_type"]
            max_m = _max_marks(q["difficulty"])
            answer_text = ans.get("answer_text")
            selected = ans.get("selected_option")

            if qtype == "text":
                sim = text_sims[idx]
                score, sim_score, feedback = _evaluate_text_row(
                    sim, q.get("keywords"), answer_text or "", max_m
                )
                stored_sel = None
                stored_text = answer_text
            elif qtype == "mcq":
                if selected is None or (isinstance(selected, str) and not str(selected).strip()):
                    return None, f"selected_option required for MCQ question {q['id']}", 400
                score, sim_score, feedback = _evaluate_mcq(
                    selected, q.get("correct_option"), max_m
                )
                stored_sel = (str(selected).strip().upper()[:1] or None)
                stored_text = None
            elif qtype == "coding":
                code_answer = "" if answer_text is None else answer_text
                score, sim_score, feedback = _evaluate_coding(
                    code_answer, q.get("expected_output"), max_m
                )
                stored_sel = None
                stored_text = code_answer
            else:
                return None, f"Unsupported question type for id {q['id']}", 400

            total_score += score
            per_question.append(
                {
                    "question_id": q["id"],
                    "score": score,
                    "similarity_score": sim_score,
                    "ai_feedback": feedback,
                    "stored_answer_text": stored_text,
                    "stored_selected_option": stored_sel,
                }
            )

        n = len(per_question)
        max_possible = sum(_max_marks(qmap[pq["question_id"]]["difficulty"]) for pq in per_question)
        average_score = round(total_score / n, 4) if n else 0.0
        passed = total_score >= PASS_MARK_FRACTION * max_possible
        result_status = "pass" if passed else "fail"

        cursor.execute(
            """
            DELETE FROM answers
            WHERE user_id = %s AND interview_id = %s AND question_id IN ({})
            """.format(",".join(["%s"] * len(question_ids))),
            (user_id, interview_id, *question_ids),
        )

        for pq in per_question:
            cursor.execute(
                """
                INSERT INTO answers (
                    user_id, interview_id, question_id,
                    answer_text, selected_option, score, similarity_score, ai_feedback
                )
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                """,
                (
                    user_id,
                    interview_id,
                    pq["question_id"],
                    pq["stored_answer_text"],
                    pq["stored_selected_option"],
                    pq["score"],
                    pq["similarity_score"],
                    pq["ai_feedback"],
                ),
            )

        # Calculate time taken (handle null started_at gracefully)
        if session.get("started_at"):
            cursor.execute(
                """
                SELECT TIMESTAMPDIFF(SECOND, started_at, %s) AS time_taken_seconds
                FROM interview_sessions
                WHERE id = %s
                """,
                (_utc_now_naive(), session["id"]),
            )
            time_result = cursor.fetchone()
            time_taken = time_result["time_taken_seconds"] if time_result else None
        else:
            time_taken = None

        cursor.execute(
            """
            UPDATE interview_sessions
            SET status = 'completed', ends_at = %s
            WHERE id = %s
            """,
            (_utc_now_naive(), session["id"]),
        )

        # Update interview status to completed
        cursor.execute(
            """
            UPDATE interviews
            SET status = 'completed'
            WHERE id = %s
            """,
            (interview_id,),
        )

        cursor.execute(
            """
            SELECT id FROM results
            WHERE user_id = %s AND interview_id = %s
            LIMIT 1
            """,
            (user_id, interview_id),
        )
        existing_result = cursor.fetchone()
        if not existing_result:
            cursor.execute(
                """
                INSERT INTO results (user_id, interview_id, total_score, average_score, result_status)
                VALUES (%s, %s, %s, %s, %s)
                """,
                (user_id, interview_id, round(total_score, 4), average_score, result_status),
            )

        connection.commit()

        return (
            {
                "interview_id": interview_id,
                "total_score": round(total_score, 4),
                "average_score": average_score,
                "max_possible": round(max_possible, 4),
                "result_status": result_status,
                "time_taken_seconds": time_taken,
                "results": [
                    {
                        "question_id": p["question_id"],
                        "score": p["score"],
                        "similarity_score": p["similarity_score"],
                        "ai_feedback": p["ai_feedback"],
                    }
                    for p in per_question
                ],
            },
            None,
            200,
        )

    except mysql.connector.Error as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.exception("Answer submission database error: %s", error)
        return None, "Unable to submit answers right now", 500
    except Exception as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.exception("Answer submission evaluation error: %s", error)
        return None, "Answer evaluation failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def ao_star_pass_path(user_id, interview_id):
    """
    AO* algorithm for pass path analysis - finds minimum cost paths to pass interview.
    
    Args:
        user_id: Integer ID of the user
        interview_id: Integer ID of the interview
        
    Returns:
        Tuple of (payload, error_message, status_code)
    """
    connection = None
    cursor = None
    
    try:
        if not isinstance(user_id, int) or not isinstance(interview_id, int):
            return None, "user_id and interview_id must be integers", 400
        
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Load all questions for this interview
        cursor.execute(
            """
            SELECT 
                q.id,
                q.question_type,
                q.difficulty
            FROM interview_questions iq
            JOIN questions q ON iq.question_id = q.id
            WHERE iq.interview_id = %s
            """,
            (interview_id,)
        )
        questions = cursor.fetchall()
        
        if not questions:
            return None, "No questions found for this interview", 404
        
        # Calculate total max score and pass threshold
        max_marks_by_difficulty = {"easy": 5, "medium": 10, "hard": 15}
        total_max = sum(max_marks_by_difficulty.get(q["difficulty"], 10) for q in questions)
        pass_threshold = total_max * 0.5
        
        # Separate questions by type and difficulty
        hard_qs = [q for q in questions if q["difficulty"] == "hard"]
        text_qs = [q for q in questions if q["question_type"] == "text"]
        mcq_qs = [q for q in questions if q["question_type"] == "mcq"]
        
        # Define 3 solution paths (OR node - only ONE needs to succeed)
        solution_paths = []
        
        # Path A: Score >= 50% on ALL questions
        path_a_requirements = []
        for q in questions:
            max_m = max_marks_by_difficulty.get(q["difficulty"], 10)
            min_score_pct = 50  # 50% of max marks
            min_score_abs = max_m * 0.5
            
            path_a_requirements.append({
                "question_id": q["id"],
                "min_score_pct": min_score_pct,
                "min_score_abs": min_score_abs,
                "difficulty": q["difficulty"],
                "question_type": q["question_type"]
            })
        
        solution_paths.append({
            "path_name": "Path A - All Questions 50%",
            "description": "Score at least 50% on ALL questions",
            "requirements": path_a_requirements,
            "cost": len(questions)
        })
        
        # Path B: Score 100% on ALL hard questions only
        if hard_qs:
            path_b_requirements = []
            for q in hard_qs:
                max_m = max_marks_by_difficulty.get(q["difficulty"], 15)
                
                path_b_requirements.append({
                    "question_id": q["id"],
                    "min_score_pct": 100,  # 100% of max marks
                    "min_score_abs": max_m,
                    "difficulty": q["difficulty"],
                    "question_type": q["question_type"]
                })
            
            solution_paths.append({
                "path_name": "Path B - Hard Questions 100%",
                "description": "Score 100% on ALL hard questions only",
                "requirements": path_b_requirements,
                "cost": len(hard_qs)
            })
        
        # Path C: Score >= 70% on ALL text questions AND 100% on ALL mcq questions
        if text_qs and mcq_qs:
            path_c_requirements = []
            
            # Text questions: 70%
            for q in text_qs:
                max_m = max_marks_by_difficulty.get(q["difficulty"], 10)
                min_score_abs = max_m * 0.7
                
                path_c_requirements.append({
                    "question_id": q["id"],
                    "min_score_pct": 70,  # 70% of max marks
                    "min_score_abs": min_score_abs,
                    "difficulty": q["difficulty"],
                    "question_type": q["question_type"]
                })
            
            # MCQ questions: 100%
            for q in mcq_qs:
                max_m = max_marks_by_difficulty.get(q["difficulty"], 10)
                
                path_c_requirements.append({
                    "question_id": q["id"],
                    "min_score_pct": 100,  # 100% of max marks
                    "min_score_abs": max_m,
                    "difficulty": q["difficulty"],
                    "question_type": q["question_type"]
                })
            
            solution_paths.append({
                "path_name": "Path C - Text 70% + MCQ 100%",
                "description": "Score at least 70% on text questions AND 100% on MCQ questions",
                "requirements": path_c_requirements,
                "cost": len(text_qs) + len(mcq_qs)
            })
        
        # Sort valid paths by cost ascending (AO* picks minimum cost)
        valid_paths = [path for path in solution_paths if path["requirements"]]
        valid_paths.sort(key=lambda x: x["cost"])
        
        optimal_path = valid_paths[0] if valid_paths else None
        
        payload = {
            "interview_id": interview_id,
            "user_id": user_id,
            "algorithm": "AO*",
            "total_questions": len(questions),
            "total_max_score": total_max,
            "pass_threshold": pass_threshold,
            "or_node_description": "PASS INTERVIEW — any ONE solution path is sufficient",
            "solution_paths": solution_paths,
            "optimal_path": optimal_path,
            "recommendation": f"Minimum effort: {optimal_path['description']}" if optimal_path else "No valid paths found"
        }
        
        return payload, None, 200
        
    except mysql.connector.Error as error:
        logger.exception("AO* pass path analysis database error: %s", error)
        return None, "Unable to generate pass path analysis right now", 500
    except Exception as error:
        logger.exception("AO* pass path analysis algorithm error: %s", error)
        return None, "Pass path analysis failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def backward_chaining_score_explanation(user_id, interview_id, question_id):
    """
    Backward chaining algorithm for score explanation.
    
    Args:
        user_id: Integer ID of the user
        interview_id: Integer ID of the interview
        question_id: Integer ID of the question
        
    Returns:
        Tuple of (payload, error_message, status_code)
    """
    connection = None
    cursor = None
    
    try:
        if not all(isinstance(x, int) for x in [user_id, interview_id, question_id]):
            return None, "user_id, interview_id, and question_id must be integers", 400
        
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Query answer and question details
        cursor.execute(
            """
            SELECT 
                a.score,
                a.similarity_score,
                a.ai_feedback,
                a.answer_text,
                a.selected_option,
                q.question_type,
                q.difficulty,
                q.correct_answer,
                q.correct_option,
                q.keywords,
                q.expected_output
            FROM answers a
            JOIN questions q ON a.question_id = q.id
            WHERE a.user_id = %s AND a.interview_id = %s AND a.question_id = %s
            """,
            (user_id, interview_id, question_id)
        )
        result = cursor.fetchone()
        
        if not result:
            return None, "Answer not found for this question", 404
        
        # Extract data
        score = result["score"] or 0.0
        similarity_score = result["similarity_score"] or 0.0
        ai_feedback = result["ai_feedback"] or ""
        answer_text = result["answer_text"] or ""
        selected_option = result["selected_option"] or ""
        question_type = result["question_type"]
        difficulty = result["difficulty"]
        correct_answer = result["correct_answer"] or ""
        correct_option = result["correct_option"] or ""
        keywords = result["keywords"] or ""
        expected_output = result["expected_output"] or ""
        
        # Calculate max marks and percentage
        max_marks = {"easy": 5, "medium": 10, "hard": 15}.get(difficulty, 10)
        score_pct = (score / max_marks) * 100 if max_marks > 0 else 0.0
        
        # Build trace by working BACKWARD from final score
        trace = []
        goal = {
            "description": "Why did I score X/Y?",
            "achieved": score >= max_marks * 0.5
        }
        
        if question_type == "text":
            # Step 1 (BACKWARD from score): Check similarity_score
            if similarity_score > 0.7:
                finding = "High semantic similarity to model answer"
                value = similarity_score
            else:
                finding = "Low semantic similarity to model answer"
                value = similarity_score
            
            trace.append({
                "step": 1,
                "rule": "Score depends on semantic similarity",
                "check": "similarity_score",
                "value": round(value, 3),
                "finding": finding,
                "direction": "BACKWARD"
            })
            
            # Step 2 (BACKWARD from similarity): Check keyword match
            if keywords and keywords.strip():
                keyword_overlap = _keyword_overlap_score(keywords, answer_text)
                if keyword_overlap is not None:
                    finding = "Keywords impacted 30% of final score"
                    value = keyword_overlap
                else:
                    finding = "No keywords configured or matched"
                    value = 0.0
                
                trace.append({
                    "step": 2,
                    "rule": "Similarity influenced by keyword coverage",
                    "check": "keyword_overlap",
                    "value": round(value, 3),
                    "finding": finding,
                    "direction": "BACKWARD"
                })
            
            # Step 3 (Root Cause)
            if similarity_score < 0.5:
                root_cause = "Root cause: answer semantics differ significantly from expected answer"
            elif similarity_score < 0.7:
                root_cause = "Root cause: partial match — answer partially correct"
            else:
                root_cause = "Root cause: good answer — similarity above threshold"
            
            trace.append({
                "step": 3,
                "rule": "Root cause analysis",
                "check": "semantic_analysis",
                "value": round(similarity_score, 3),
                "finding": root_cause,
                "direction": "BACKWARD"
            })
            
        elif question_type == "mcq":
            # Step 1 (BACKWARD from score): Check option match
            selected_clean = (selected_option or "").strip().upper()[:1]
            correct_clean = (correct_option or "").strip().upper()[:1]
            
            if selected_clean == correct_clean:
                finding = "Correct"
                value = selected_clean
            else:
                finding = f"Wrong — correct was {correct_clean}"
                value = selected_clean
            
            trace.append({
                "step": 1,
                "rule": "Score depends on option selection",
                "check": "option_match",
                "value": value,
                "finding": finding,
                "direction": "BACKWARD"
            })
            
            # Step 2 (Root Cause)
            if selected_clean == correct_clean:
                root_cause = "Correct option selected"
            else:
                root_cause = "Incorrect option selected"
            
            trace.append({
                "step": 2,
                "rule": "Root cause analysis",
                "check": "option_analysis",
                "value": value,
                "finding": root_cause,
                "direction": "BACKWARD"
            })
            
        elif question_type == "coding":
            # Step 1 (BACKWARD from score): Check output similarity ratio
            from difflib import SequenceMatcher
            answer_clean = _normalize_ws(answer_text)
            expected_clean = _normalize_ws(expected_output)
            
            if answer_clean and expected_clean:
                ratio = SequenceMatcher(None, answer_clean, expected_clean).ratio()
                if ratio > 0.9:
                    finding = "Output closely matched"
                else:
                    finding = "Output did not match expected"
                value = ratio
            else:
                finding = "No output to compare"
                value = 0.0
            
            trace.append({
                "step": 1,
                "rule": "Score depends on output similarity",
                "check": "output_match_ratio",
                "value": round(value, 3),
                "finding": finding,
                "direction": "BACKWARD"
            })
            
            # Step 2 (Root Cause)
            if ratio > 0.9:
                root_cause = "Code produces correct output"
            else:
                root_cause = "Code produces different output than expected"
            
            trace.append({
                "step": 2,
                "rule": "Root cause analysis",
                "check": "code_execution",
                "value": round(value, 3),
                "finding": root_cause,
                "direction": "BACKWARD"
            })
        
        else:
            return None, f"Unsupported question type: {question_type}", 400
        
        # Build final payload
        payload = {
            "algorithm": "Backward Chaining",
            "question_id": question_id,
            "question_type": question_type,
            "difficulty": difficulty,
            "score_earned": round(score, 2),
            "max_score": max_marks,
            "score_percentage": round(score_pct, 2),
            "goal": goal,
            "trace": trace,
            "summary": f"Score {round(score, 2)}/{max_marks} — {trace[-1]['finding']}"
        }
        
        return payload, None, 200
        
    except mysql.connector.Error as error:
        logger.exception("Backward chaining score explanation database error: %s", error)
        return None, "Unable to generate score explanation right now", 500
    except Exception as error:
        logger.exception("Backward chaining score explanation algorithm error: %s", error)
        return None, "Score explanation failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
