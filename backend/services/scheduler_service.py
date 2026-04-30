import logging
import heapq

import mysql.connector

from utils.db import get_db_connection

logger = logging.getLogger(__name__)


def _estimate_interview_difficulty(cursor, interview_id):
    """
    Helper function to estimate interview difficulty by averaging question difficulties.
    
    Args:
        cursor: Database cursor
        interview_id: Interview ID
        
    Returns:
        Tuple of (difficulty_score, difficulty_label)
    """
    try:
        cursor.execute(
            """
            SELECT q.difficulty
            FROM interview_questions iq
            JOIN questions q ON iq.question_id = q.id
            WHERE iq.interview_id = %s
            """,
            (interview_id,)
        )
        questions = cursor.fetchall()
        
        if not questions:
            return 2.0, "medium"  # Default if no questions assigned
        
        # Map difficulty to numeric values: easy=1, medium=2, hard=3
        difficulty_values = {"easy": 1, "medium": 2, "hard": 3}
        total_score = 0
        count = 0
        
        for question in questions:
            difficulty = question.get("difficulty", "medium")
            total_score += difficulty_values.get(difficulty, 2)
            count += 1
        
        avg_score = total_score / count if count > 0 else 2.0
        
        # Assign difficulty label
        if avg_score < 1.5:
            label = "easy"
        elif avg_score > 2.5:
            label = "hard"
        else:
            label = "medium"
        
        return avg_score, label
        
    except mysql.connector.Error:
        return 2.0, "medium"  # Default on error


def astar_interview_order(user_id):
    """
    A* algorithm for optimal interview ordering based on difficulty.
    
    Args:
        user_id: Integer ID of the user
        
    Returns:
        Tuple of (payload, error_message, status_code)
    """
    connection = None
    cursor = None
    
    try:
        if not isinstance(user_id, int):
            return None, "user_id must be an integer", 400
        
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Load all interviews where user has registration AND interview is scheduled
        cursor.execute(
            """
            SELECT 
                i.id,
                i.title,
                i.domain_id,
                i.interview_date,
                i.duration_minutes,
                d.name AS domain_name
            FROM interviews i
            JOIN domains d ON i.domain_id = d.id
            JOIN interview_registrations ir ON i.id = ir.interview_id
            WHERE ir.user_id = %s AND i.status = 'scheduled'
            ORDER BY i.interview_date ASC
            """,
            (user_id,)
        )
        interviews = cursor.fetchall()
        
        if not interviews:
            return {
                "user_id": user_id,
                "algorithm": "A*",
                "total_interviews": 0,
                "recommended_order": [],
                "note": "No scheduled interviews found for this user."
            }, None, 200
        
        # Calculate difficulty scores for each interview
        interview_data = []
        for interview in interviews:
            difficulty_score, difficulty_label = _estimate_interview_difficulty(cursor, interview["id"])
            
            interview_data.append({
                "interview_id": interview["id"],
                "title": interview["title"],
                "domain_name": interview["domain_name"],
                "difficulty_score": difficulty_score,
                "difficulty_label": difficulty_label,
                "interview_date": interview["interview_date"].isoformat() if interview.get("interview_date") else None,
                "duration_minutes": interview["duration_minutes"] or 0
            })
        
        # A* algorithm implementation
        total_interviews = len(interview_data)
        
        # State: (path_list, remaining_tuple)
        # f(n) = g(n) + h(n) where:
        # g(n) = sum of difficulty_scores of interviews done so far
        # h(n) = sum of difficulty_scores of remaining interviews (admissible heuristic)
        
        initial_path = []
        initial_remaining = tuple(range(total_interviews))
        initial_g = 0.0
        initial_h = sum(interview_data[i]["difficulty_score"] for i in initial_remaining)
        initial_f = initial_g + initial_h
        
        heap = [(initial_f, initial_g, initial_path, initial_remaining)]
        visited = {frozenset(initial_remaining)}
        max_heap_size = 100000
        
        best_solution = None
        iterations = 0
        
        while heap and iterations < max_heap_size:
            f_cost, g_cost, path, remaining = heapq.heappop(heap)
            iterations += 1
            
            # Goal: no remaining interviews
            if not remaining:
                best_solution = path
                break
            
            # Generate next states
            for i, interview_idx in enumerate(remaining):
                # Add this interview to path
                new_path = path + [interview_idx]
                new_remaining = tuple(remaining[:i] + remaining[i+1:])
                
                # Calculate costs
                interview_difficulty = interview_data[interview_idx]["difficulty_score"]
                new_g = g_cost + interview_difficulty
                new_h = sum(interview_data[idx]["difficulty_score"] for idx in new_remaining)
                new_f = new_g + new_h
                
                state_key = frozenset(new_remaining)
                if state_key not in visited:
                    visited.add(state_key)
                    heapq.heappush(heap, (new_f, new_g, new_path, new_remaining))
            
            # Safety check: if heap grows too large, use greedy fallback
            if len(heap) > max_heap_size:
                logger.warning(f"A* heap exceeded size limit, using greedy fallback for user {user_id}")
                break
        
        # Fallback: sort by difficulty score ascending if A* couldn't complete
        if not best_solution:
            logger.warning(f"A* could not find optimal solution, using greedy sort for user {user_id}")
            sorted_indices = sorted(range(total_interviews), 
                                  key=lambda i: interview_data[i]["difficulty_score"])
        else:
            sorted_indices = best_solution
        
        # Build recommended order
        recommended_order = []
        for rank, idx in enumerate(sorted_indices, 1):
            interview = interview_data[idx]
            difficulty_score = interview["difficulty_score"]
            difficulty_label = interview["difficulty_label"]
            
            rationale = f"Attempt this first — difficulty score {difficulty_score:.1f} ({difficulty_label})"
            
            recommended_order.append({
                "rank": rank,
                "interview_id": interview["interview_id"],
                "title": interview["title"],
                "domain_name": interview["domain_name"],
                "difficulty_score": round(difficulty_score, 2),
                "difficulty_label": difficulty_label,
                "interview_date": interview["interview_date"],
                "duration_minutes": interview["duration_minutes"],
                "rationale": rationale
            })
        
        payload = {
            "user_id": user_id,
            "algorithm": "A*",
            "total_interviews": total_interviews,
            "recommended_order": recommended_order,
            "note": "A* optimizes your learning path from easiest to hardest difficulty."
        }
        
        return payload, None, 200
        
    except mysql.connector.Error as error:
        logger.exception("A* interview ordering database error: %s", error)
        return None, "Unable to generate interview order right now", 500
    except Exception as error:
        logger.exception("A* interview ordering algorithm error: %s", error)
        return None, "Interview ordering failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
