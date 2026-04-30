import logging
from collections import deque

import mysql.connector

from utils.db import get_db_connection

logger = logging.getLogger(__name__)


def bfs_suggest_questions(domain_id, target_distribution):
    """
    BFS-based question recommendation algorithm.
    
    Args:
        domain_id: Integer ID of the domain
        target_distribution: Dict with question type counts, e.g., {"text": 2, "mcq": 2, "coding": 1}
    
    Returns:
        Tuple of (payload, error_message, status_code)
    """
    connection = None
    cursor = None
    
    try:
        # Validate inputs
        if not isinstance(domain_id, int):
            return None, "domain_id must be an integer", 400
        
        if not isinstance(target_distribution, dict):
            target_distribution = {"text": 2, "mcq": 2, "coding": 1}
        
        # Validate target distribution
        valid_types = {"text", "mcq", "coding"}
        for qtype, count in target_distribution.items():
            if qtype not in valid_types:
                return None, f"Invalid question type: {qtype}. Must be one of {valid_types}", 400
            if not isinstance(count, int) or count < 0:
                return None, f"Invalid count for {qtype}: {count}. Must be non-negative integer", 400
        
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Verify domain exists
        cursor.execute("SELECT id FROM domains WHERE id = %s", (domain_id,))
        if not cursor.fetchone():
            return None, "Domain not found", 404
        
        # Load all questions for the domain
        cursor.execute(
            """
            SELECT id, question_text, question_type, difficulty
            FROM questions
            WHERE domain_id = %s
            ORDER BY id ASC
            """,
            (domain_id,)
        )
        all_questions = cursor.fetchall()
        
        if not all_questions:
            return {
                "domain_id": domain_id,
                "suggested_questions": [],
                "type_distribution": {"text": 0, "mcq": 0, "coding": 0},
                "difficulty_distribution": {"easy": 0, "medium": 0, "hard": 0},
                "bfs_iterations": 0,
                "algorithm": "BFS",
                "total_suggested": 0
            }, None, 200
        
        # BFS implementation
        bfs_iterations = 0
        max_iterations = 5000
        
        # State: frozenset of selected question IDs
        initial_state = frozenset()
        queue = deque([initial_state])
        visited = {initial_state}
        
        target_total = sum(target_distribution.values())
        best_match = None
        best_score = -1
        
        while queue and bfs_iterations < max_iterations:
            current_state = queue.popleft()
            bfs_iterations += 1
            
            # Check if current state matches target distribution
            if len(current_state) == target_total:
                # Calculate type distribution for current state
                current_questions = [q for q in all_questions if q["id"] in current_state]
                type_counts = {"text": 0, "mcq": 0, "coding": 0}
                for q in current_questions:
                    type_counts[q["question_type"]] += 1
                
                # Check if matches target distribution
                if type_counts == target_distribution:
                    best_match = current_questions
                    break
                
                # Calculate match score for fallback
                score = sum(1 for qtype in valid_types 
                          if type_counts[qtype] == target_distribution[qtype])
                if score > best_score:
                    best_score = score
                    best_match = current_questions
            
            # Generate next states (add one more question)
            if len(current_state) < target_total:
                for question in all_questions:
                    qid = question["id"]
                    if qid not in current_state:
                        # Pruning: don't add more of a type than needed
                        current_type_counts = {"text": 0, "mcq": 0, "coding": 0}
                        for existing_qid in current_state:
                            existing_q = next(q for q in all_questions if q["id"] == existing_qid)
                            current_type_counts[existing_q["question_type"]] += 1
                        
                        if current_type_counts[question["question_type"]] < target_distribution.get(question["question_type"], 0):
                            new_state = frozenset(set(current_state) | {qid})
                            if new_state not in visited:
                                visited.add(new_state)
                                queue.append(new_state)
        
        # Fallback: if no perfect match found, use first N questions
        if not best_match:
            logger.warning(f"BFS could not find perfect match for domain {domain_id}, using fallback")
            best_match = all_questions[:target_total] if target_total > 0 else []
        
        # Calculate distributions for final result
        type_dist = {"text": 0, "mcq": 0, "coding": 0}
        difficulty_dist = {"easy": 0, "medium": 0, "hard": 0}
        
        suggested_questions = []
        for q in best_match:
            type_dist[q["question_type"]] += 1
            difficulty_dist[q["difficulty"]] += 1
            
            suggested_questions.append({
                "id": q["id"],
                "question_text": q["question_text"][:100] + "..." if len(q["question_text"]) > 100 else q["question_text"],
                "question_type": q["question_type"],
                "difficulty": q["difficulty"]
            })
        
        payload = {
            "domain_id": domain_id,
            "suggested_questions": suggested_questions,
            "type_distribution": type_dist,
            "difficulty_distribution": difficulty_dist,
            "bfs_iterations": bfs_iterations,
            "algorithm": "BFS",
            "total_suggested": len(suggested_questions)
        }
        
        return payload, None, 200
        
    except mysql.connector.Error as error:
        logger.exception("BFS recommendation database error: %s", error)
        return None, "Unable to generate question recommendations right now", 500
    except Exception as error:
        logger.exception("BFS recommendation algorithm error: %s", error)
        return None, "Question recommendation failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
