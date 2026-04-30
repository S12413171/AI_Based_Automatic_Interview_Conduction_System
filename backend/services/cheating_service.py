import logging

import mysql.connector

from utils.db import get_db_connection

logger = logging.getLogger(__name__)

ALLOWED_EVENT_TYPES = frozenset({"tab_switch", "window_blur", "copy_attempt", "copy_paste", "fullscreen_exit", "camera_disabled"})

SEVERITY_MAPPING = {
    "tab_switch": "major",
    "copy_paste": "major", 
    "fullscreen_exit": "major",
    "camera_disabled": "major",
    "window_blur": "minor"
}


def log_cheat_event(user_id, interview_id, event_type, details=None):
    connection = None
    cursor = None

    if event_type not in ALLOWED_EVENT_TYPES:
        return None, (
            f"event_type must be one of: {', '.join(sorted(ALLOWED_EVENT_TYPES))}"
        ), 400

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404

        cursor.execute(
            """
            INSERT INTO cheating_logs (user_id, interview_id, event_type, details)
            VALUES (%s, %s, %s, %s)
            """,
            (user_id, interview_id, event_type, details),
        )
        connection.commit()
        return {"log_id": cursor.lastrowid}, None, 201

    except mysql.connector.Error as error:
        if connection and connection.is_connected():
            connection.rollback()
        logger.exception("Cheating log database error: %s", error)
        return None, "Unable to log cheating event right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_cheating_report(interview_id):
    connection = None
    cursor = None

    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404

        cursor.execute(
            """
            SELECT user_id, event_type, COUNT(*) AS cnt
            FROM cheating_logs
            WHERE interview_id = %s
            GROUP BY user_id, event_type
            ORDER BY user_id ASC, event_type ASC
            """,
            (interview_id,),
        )
        rows = cursor.fetchall()

        by_user = {}
        for row in rows:
            uid = row["user_id"]
            et = row["event_type"] or "unknown"
            c = int(row["cnt"])
            if uid not in by_user:
                by_user[uid] = {"total_violations": 0, "by_event_type": {}}
            by_user[uid]["total_violations"] += c
            by_user[uid]["by_event_type"][et] = c

        users = [
            {
                "user_id": uid,
                "total_violations": data["total_violations"],
                "by_event_type": data["by_event_type"],
            }
            for uid, data in sorted(by_user.items(), key=lambda x: x[0])
        ]

        payload = {
            "interview_id": interview_id,
            "users": users,
        }
        return payload, None, 200

    except mysql.connector.Error as error:
        logger.exception("Cheating report database error: %s", error)
        return None, "Unable to fetch cheating report right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def list_cheating_logs(interview_id=None, user_id=None):
    connection = None
    cursor = None
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)

        query = """
            SELECT 
                cl.id, cl.user_id, cl.interview_id, cl.event_type, cl.details, cl.event_time,
                u.name as candidate_name, u.email as user_email,
                i.title as interview_title
            FROM cheating_logs cl
            LEFT JOIN users u ON cl.user_id = u.id
            LEFT JOIN interviews i ON cl.interview_id = i.id
            WHERE 1=1
        """
        params = []
        if interview_id is not None:
            query += " AND interview_id = %s"
            params.append(interview_id)
        if user_id is not None:
            query += " AND user_id = %s"
            params.append(user_id)
        query += " ORDER BY event_time DESC, id DESC"

        cursor.execute(query, tuple(params))
        rows = cursor.fetchall()
        for row in rows:
            row["event_time"] = row["event_time"].isoformat() if row.get("event_time") else None
        return {"logs": rows}, None, 200
    except mysql.connector.Error as error:
        logger.exception("Cheating logs database error: %s", error)
        return None, "Unable to fetch cheating logs right now", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()


def get_dfs_violation_tree(interview_id, user_id=None):
    """
    DFS-based cheating pattern tree analysis.
    
    Args:
        interview_id: Integer ID of the interview
        user_id: Optional integer ID to filter by specific user
    
    Returns:
        Tuple of (payload, error_message, status_code)
    """
    connection = None
    cursor = None
    
    try:
        connection = get_db_connection()
        cursor = connection.cursor(dictionary=True)
        
        # Verify interview exists
        cursor.execute("SELECT id FROM interviews WHERE id = %s", (interview_id,))
        if not cursor.fetchone():
            return None, "Interview not found", 404
        
        # Load cheating logs with user information
        query = """
            SELECT 
                cl.id as event_id,
                cl.user_id,
                cl.event_type,
                cl.details,
                cl.event_time,
                u.name as candidate_name,
                u.email as email
            FROM cheating_logs cl
            JOIN users u ON cl.user_id = u.id
            WHERE cl.interview_id = %s
        """
        params = [interview_id]
        
        if user_id is not None:
            query += " AND cl.user_id = %s"
            params.append(user_id)
        
        query += " ORDER BY cl.user_id ASC, cl.event_time ASC"
        
        cursor.execute(query, tuple(params))
        logs = cursor.fetchall()
        
        if not logs:
            return {
                "interview_id": interview_id,
                "algorithm": "DFS",
                "total_candidates_flagged": 0,
                "violation_trees": []
            }, None, 200
        
        # Build adjacency structure: user_id -> {event_type -> [events]}
        adjacency = {}
        for log in logs:
            uid = log["user_id"]
            event_type = log["event_type"]
            
            if uid not in adjacency:
                adjacency[uid] = {
                    "candidate_name": log["candidate_name"],
                    "email": log["email"],
                    "events_by_type": {}
                }
            
            if event_type not in adjacency[uid]["events_by_type"]:
                adjacency[uid]["events_by_type"][event_type] = []
            
            adjacency[uid]["events_by_type"][event_type].append({
                "event_id": log["event_id"],
                "details": log["details"],
                "event_time": log["event_time"].isoformat() if log.get("event_time") else None
            })
        
        # DFS traversal for each candidate
        violation_trees = []
        
        for uid, user_data in adjacency.items():
            # Stack for DFS (LIFO) - each entry: (event_type, visited_branches)
            stack = []
            visited_event_types = set()
            dfs_traversal_order = []
            
            # Initialize stack with all event types
            event_types = list(user_data["events_by_type"].keys())
            
            # Sort branches by count descending for readability
            event_types.sort(key=lambda et: len(user_data["events_by_type"][et]), reverse=True)
            
            for event_type in event_types:
                stack.append(event_type)
            
            # DFS traversal
            while stack:
                current_event_type = stack.pop()
                
                if current_event_type in visited_event_types:
                    continue
                
                visited_event_types.add(current_event_type)
                dfs_traversal_order.append(current_event_type)
            
            # Build branches for output
            branches = []
            total_violations = 0
            
            for event_type in dfs_traversal_order:
                events = user_data["events_by_type"][event_type]
                count = len(events)
                total_violations += count
                
                severity = SEVERITY_MAPPING.get(event_type, "minor")
                
                branches.append({
                    "event_type": event_type,
                    "count": count,
                    "severity": severity,
                    "events": events
                })
            
            violation_trees.append({
                "user_id": uid,
                "candidate_name": user_data["candidate_name"],
                "email": user_data["email"],
                "total_violations": total_violations,
                "dfs_traversal_order": dfs_traversal_order,
                "branches": branches
            })
        
        # Sort candidates by total violations descending
        violation_trees.sort(key=lambda x: x["total_violations"], reverse=True)
        
        payload = {
            "interview_id": interview_id,
            "algorithm": "DFS",
            "total_candidates_flagged": len(violation_trees),
            "violation_trees": violation_trees
        }
        
        return payload, None, 200
        
    except mysql.connector.Error as error:
        logger.exception("DFS violation tree database error: %s", error)
        return None, "Unable to generate violation tree right now", 500
    except Exception as error:
        logger.exception("DFS violation tree algorithm error: %s", error)
        return None, "Violation tree generation failed", 500
    finally:
        if cursor:
            cursor.close()
        if connection and connection.is_connected():
            connection.close()
