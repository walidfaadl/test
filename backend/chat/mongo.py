"""MongoDB access layer for chat data (conversations, messages)."""
from datetime import datetime, timezone
from functools import lru_cache
from typing import Optional

from bson import ObjectId
from django.conf import settings
from pymongo import ASCENDING, DESCENDING, MongoClient


@lru_cache(maxsize=1)
def get_client() -> MongoClient:
    return MongoClient(settings.MONGO_URI, tz_aware=True)


def get_db():
    return get_client()[settings.MONGO_DB]


def conversations():
    return get_db().conversations


def messages():
    return get_db().messages


def ensure_indexes():
    conversations().create_index([("participants", ASCENDING)])
    conversations().create_index([("updated_at", DESCENDING)])
    messages().create_index([("conversation_id", ASCENDING), ("created_at", ASCENDING)])
    messages().create_index([("created_at", DESCENDING)])


def now():
    return datetime.now(timezone.utc)


def serialize_message(doc: dict) -> dict:
    if not doc:
        return doc
    return {
        "id": str(doc["_id"]),
        "conversation_id": str(doc["conversation_id"]),
        "sender_id": doc["sender_id"],
        "type": doc.get("type", "text"),
        "text": doc.get("text", ""),
        "attachment": doc.get("attachment"),
        "created_at": doc["created_at"].isoformat(),
        "read_by": doc.get("read_by", []),
    }


def serialize_conversation(doc: dict) -> dict:
    if not doc:
        return doc
    return {
        "id": str(doc["_id"]),
        "type": doc.get("type", "direct"),
        "title": doc.get("title", ""),
        "participants": doc.get("participants", []),
        "created_by": doc.get("created_by"),
        "created_at": doc["created_at"].isoformat(),
        "updated_at": doc["updated_at"].isoformat(),
        "last_message": doc.get("last_message"),
    }


def get_or_create_direct(user_a_id: int, user_b_id: int) -> dict:
    """Find or create a 1:1 conversation between two users."""
    pair = sorted([user_a_id, user_b_id])
    existing = conversations().find_one({
        "type": "direct",
        "participants": pair,
    })
    if existing:
        return existing
    t = now()
    doc = {
        "type": "direct",
        "title": "",
        "participants": pair,
        "created_by": user_a_id,
        "created_at": t,
        "updated_at": t,
        "last_message": None,
    }
    res = conversations().insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


def create_group(title: str, participant_ids: list, created_by: int) -> dict:
    t = now()
    doc = {
        "type": "group",
        "title": title,
        "participants": sorted(set(participant_ids + [created_by])),
        "created_by": created_by,
        "created_at": t,
        "updated_at": t,
        "last_message": None,
    }
    res = conversations().insert_one(doc)
    doc["_id"] = res.inserted_id
    return doc


def list_user_conversations(user_id: int) -> list:
    cur = conversations().find({"participants": user_id}).sort("updated_at", DESCENDING)
    return [serialize_conversation(d) for d in cur]


def get_conversation(conversation_id: str) -> Optional[dict]:
    try:
        oid = ObjectId(conversation_id)
    except Exception:
        return None
    return conversations().find_one({"_id": oid})


def user_in_conversation(user_id: int, conversation_id: str) -> bool:
    conv = get_conversation(conversation_id)
    return bool(conv and user_id in conv.get("participants", []))


def insert_message(conversation_id: str, sender_id: int, msg_type: str,
                   text: str = "", attachment: Optional[dict] = None) -> dict:
    oid = ObjectId(conversation_id)
    t = now()
    doc = {
        "conversation_id": oid,
        "sender_id": sender_id,
        "type": msg_type,
        "text": text,
        "attachment": attachment,
        "created_at": t,
        "read_by": [sender_id],
    }
    res = messages().insert_one(doc)
    doc["_id"] = res.inserted_id

    preview = text if msg_type == "text" else f"[{msg_type}]"
    conversations().update_one(
        {"_id": oid},
        {"$set": {
            "updated_at": t,
            "last_message": {
                "id": str(res.inserted_id),
                "sender_id": sender_id,
                "type": msg_type,
                "preview": preview[:120],
                "created_at": t.isoformat(),
            },
        }},
    )
    return doc


def list_messages(conversation_id: str, limit: int = 50, before: Optional[str] = None) -> list:
    oid = ObjectId(conversation_id)
    query = {"conversation_id": oid}
    if before:
        try:
            query["_id"] = {"$lt": ObjectId(before)}
        except Exception:
            pass
    cur = messages().find(query).sort("_id", DESCENDING).limit(limit)
    docs = list(cur)
    docs.reverse()
    return [serialize_message(d) for d in docs]


def mark_read(conversation_id: str, user_id: int):
    oid = ObjectId(conversation_id)
    messages().update_many(
        {"conversation_id": oid, "read_by": {"$ne": user_id}},
        {"$push": {"read_by": user_id}},
    )
