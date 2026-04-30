import logging
from typing import Optional

import mysql.connector

from utils.db import get_db_connection

logger = logging.getLogger(__name__)

_MAX_MARKS_SQL = """
    CASE q.difficulty
        WHEN 'easy' THEN 5
        WHEN 'medium' THEN 10
        WHEN 'hard' THEN 15
        ELSE 10
    END
"""


def _safe_pct(numer: float, denom: float) -> Optional[float]:
    if denom <= 0:
        return None
    return round(100.0 * numer / denom, 2)


def get_dashboard_metrics():
    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT COUNT(*) AS c FROM users WHERE role <> 'admin'")
        total_users = int(cursor.fetchone()["c"])

        cursor.execute("SELECT COUNT(*) AS c FROM users WHERE role = 'candidate'")
        total_candidates = int(cursor.fetchone()["c"])

        cursor.execute("SELECT COUNT(*) AS c FROM interviews")
        total_interviews = int(cursor.fetchone()["c"])

        cursor.execute("SELECT COUNT(*) AS c FROM interview_sessions")
        total_sessions = int(cursor.fetchone()["c"])

        cursor.execute("SELECT COUNT(*) AS c FROM results")
        total_attempts = cursor.fetchone()["c"]

        cursor.execute(
            """
            SELECT result_status, COUNT(*) AS c
            FROM results
            GROUP BY result_status
            """
        )
        status_rows = cursor.fetchall()
        pass_count = 0
        fail_count = 0
        for row in status_rows:
            if row["result_status"] == "pass":
                pass_count = row["c"]
            elif row["result_status"] == "fail":
                fail_count = row["c"]

        graded = pass_count + fail_count
        pass_percentage = _safe_pct(pass_count, graded)

        cursor.execute(
            """
            SELECT
                u.id AS user_id,
                u.name,
                u.email,
                SUM(r.total_score) AS cumulative_total_score,
                MAX(r.total_score) AS best_single_attempt_score,
                COUNT(r.id) AS completed_interviews,
                SUM(CASE WHEN r.result_status = 'pass' THEN 1 ELSE 0 END) AS passes
            FROM results r
            INNER JOIN users u ON u.id = r.user_id AND u.role = 'candidate'
            GROUP BY u.id, u.name, u.email
            ORDER BY cumulative_total_score DESC,
                     best_single_attempt_score DESC,
                     completed_interviews DESC
            LIMIT 5
            """
        )
        top_rows = cursor.fetchall()
        top_candidates = []
        for row in top_rows:
            attempts = row["completed_interviews"] or 0
            passes = int(row["passes"] or 0)
            top_candidates.append(
                {
                    "user_id": row["user_id"],
                    "name": row["name"],
                    "email": row["email"],
                    "cumulative_total_score": round(float(row["cumulative_total_score"] or 0), 4),
                    "best_single_attempt_score": round(
                        float(row["best_single_attempt_score"] or 0), 4
                    ),
                    "completed_interviews": attempts,
                    "passes": passes,
                    "pass_rate": round(passes / attempts, 4) if attempts else None,
                    "ranking_note": "Ranked by total points earned across interviews, "
                    "then best single attempt.",
                }
            )

        cursor.execute(
            f"""
            SELECT
                q.id AS question_id,
                q.question_text,
                q.difficulty,
                q.question_type,
                COUNT(a.id) AS attempt_count,
                AVG(a.score) AS avg_raw_score,
                AVG(a.score / ({_MAX_MARKS_SQL})) AS avg_percent_of_max,
                SUM(CASE WHEN a.score <= 0 THEN 1 ELSE 0 END) AS zero_score_attempts
            FROM answers a
            INNER JOIN questions q ON q.id = a.question_id
            GROUP BY q.id, q.question_text, q.difficulty, q.question_type
            HAVING COUNT(a.id) >= 1
            ORDER BY avg_percent_of_max ASC, avg_raw_score ASC
            LIMIT 5
            """
        )
        fail_rows = cursor.fetchall()
        most_failed_questions = []
        for row in fail_rows:
            qtext = row["question_text"] or ""
            preview = (qtext[:200] + "…") if len(qtext) > 200 else qtext
            avg_pct = float(row["avg_percent_of_max"] or 0)
            avg_raw = float(row["avg_raw_score"] or 0)
            attempts = int(row["attempt_count"] or 0)
            zeros = int(row["zero_score_attempts"] or 0)
            most_failed_questions.append(
                {
                    "question_id": row["question_id"],
                    "question_text_preview": preview,
                    "difficulty": row["difficulty"],
                    "question_type": row["question_type"],
                    "attempt_count": attempts,
                    "avg_raw_score": round(avg_raw, 4),
                    "avg_percent_of_max": round(avg_pct, 4),
                    "zero_score_attempts": zeros,
                    "zero_score_rate": round(zeros / attempts, 4) if attempts else None,
                    "insight": (
                        f"Normalized to difficulty, candidates average "
                        f"{avg_pct * 100:.1f}% of max marks (raw avg {avg_raw:.2f}); "
                        f"{zeros} zero-score attempt(s) out of {attempts}."
                    ),
                }
            )

        insights = []
        if graded > 0 and pass_percentage is not None:
            insights.append(
                f"{pass_percentage}% of graded interview attempts passed "
                f"({pass_count} pass / {fail_count} fail)."
            )
        if total_candidates > 0 and total_attempts > 0:
            participation = _safe_pct(total_attempts, total_candidates)
            if participation is not None:
                insights.append(
                    f"About {participation}% of registered candidates have at least one "
                    f"graded result ({total_attempts} attempts vs {total_candidates} candidates)."
                )
        if total_interviews > 0 and total_attempts > 0:
            attempts_per_interview = round(total_attempts / total_interviews, 2)
            insights.append(
                f"Each interview averages {attempts_per_interview} graded attempt(s) "
                f"across the pool."
            )
        if most_failed_questions:
            worst = most_failed_questions[0]
            insights.append(
                f"Hardest item by normalized score: question {worst['question_id']} "
                f"({worst['avg_percent_of_max'] * 100:.1f}% of max marks, "
                f"{worst['attempt_count']} attempts)."
            )

        payload = {
            "total_users": total_users,
            "total_candidates": total_candidates,
            "total_interviews": total_interviews,
            "total_sessions": total_sessions,
            "total_attempts": total_attempts,
            "pass_count": pass_count,
            "fail_count": fail_count,
            "pass_percentage": pass_percentage,
            "top_candidates": top_candidates,
            "most_failed_questions": most_failed_questions,
            "insights": insights,
        }

        return payload, None, 200

    except mysql.connector.Error as error:
        logger.exception("Dashboard metrics database error: %s", error)
        return None, "Unable to load dashboard metrics right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
