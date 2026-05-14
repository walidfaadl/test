from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from . import mongo

User = get_user_model()


def _attach_participant_users(conv_dict: dict) -> dict:
    ids = conv_dict.get("participants", [])
    users = {u.id: {
        "id": u.id,
        "email": u.email,
        "display_name": u.display_name,
        "avatar_url": u.avatar_url,
    } for u in User.objects.filter(id__in=ids)}
    conv_dict["participants_info"] = [users[i] for i in ids if i in users]
    return conv_dict


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_conversations(request):
    items = mongo.list_user_conversations(request.user.id)
    items = [_attach_participant_users(c) for c in items]
    return Response(items)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def open_direct(request):
    other_id = request.data.get("user_id")
    try:
        other_id = int(other_id)
    except (TypeError, ValueError):
        return Response({"detail": "user_id مطلوب"}, status=400)
    if other_id == request.user.id:
        return Response({"detail": "لا يمكن فتح محادثة مع نفسك"}, status=400)
    if not User.objects.filter(id=other_id, is_active=True).exists():
        return Response({"detail": "المستخدم غير موجود"}, status=404)
    doc = mongo.get_or_create_direct(request.user.id, other_id)
    return Response(_attach_participant_users(mongo.serialize_conversation(doc)))


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def create_group(request):
    title = (request.data.get("title") or "").strip()
    participants = request.data.get("participant_ids") or []
    if not title:
        return Response({"detail": "عنوان المجموعة مطلوب"}, status=400)
    try:
        participants = [int(x) for x in participants]
    except (TypeError, ValueError):
        return Response({"detail": "قائمة المشاركين غير صحيحة"}, status=400)
    if not participants:
        return Response({"detail": "يجب إضافة عضو واحد على الأقل"}, status=400)
    valid_ids = set(User.objects.filter(id__in=participants, is_active=True).values_list("id", flat=True))
    if len(valid_ids) != len(participants):
        return Response({"detail": "بعض المستخدمين غير موجودين"}, status=400)
    doc = mongo.create_group(title, list(valid_ids), request.user.id)
    return Response(_attach_participant_users(mongo.serialize_conversation(doc)))


@api_view(["GET"])
@permission_classes([IsAuthenticated])
def list_messages_view(request, conversation_id):
    if not mongo.user_in_conversation(request.user.id, conversation_id):
        return Response({"detail": "غير مصرح"}, status=403)
    before = request.GET.get("before")
    limit = min(int(request.GET.get("limit", 50)), 200)
    items = mongo.list_messages(conversation_id, limit=limit, before=before)
    return Response(items)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def post_message(request, conversation_id):
    if not mongo.user_in_conversation(request.user.id, conversation_id):
        return Response({"detail": "غير مصرح"}, status=403)
    msg_type = request.data.get("type", "text")
    if msg_type not in {"text", "image", "audio", "video", "file"}:
        return Response({"detail": "نوع غير مدعوم"}, status=400)
    text = (request.data.get("text") or "").strip()
    attachment = request.data.get("attachment")
    if msg_type == "text" and not text:
        return Response({"detail": "النص مطلوب"}, status=400)
    if msg_type != "text" and not attachment:
        return Response({"detail": "المرفق مطلوب"}, status=400)
    doc = mongo.insert_message(conversation_id, request.user.id, msg_type, text, attachment)
    return Response(mongo.serialize_message(doc), status=status.HTTP_201_CREATED)


@api_view(["POST"])
@permission_classes([IsAuthenticated])
def mark_conversation_read(request, conversation_id):
    if not mongo.user_in_conversation(request.user.id, conversation_id):
        return Response({"detail": "غير مصرح"}, status=403)
    mongo.mark_read(conversation_id, request.user.id)
    return Response(status=204)
