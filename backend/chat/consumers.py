import json

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer

from . import mongo


class ChatConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        user = self.scope.get("user")
        if not user or user.is_anonymous:
            await self.close(code=4401)
            return
        self.conversation_id = self.scope["url_route"]["kwargs"]["conversation_id"]
        allowed = await database_sync_to_async(mongo.user_in_conversation)(user.id, self.conversation_id)
        if not allowed:
            await self.close(code=4403)
            return
        self.group_name = f"chat_{self.conversation_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        if hasattr(self, "group_name"):
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        user = self.scope["user"]
        action = content.get("action", "message")

        if action == "typing":
            await self.channel_layer.group_send(self.group_name, {
                "type": "chat.typing",
                "user_id": user.id,
            })
            return

        if action == "read":
            await database_sync_to_async(mongo.mark_read)(self.conversation_id, user.id)
            await self.channel_layer.group_send(self.group_name, {
                "type": "chat.read",
                "user_id": user.id,
            })
            return

        # default: new message
        msg_type = content.get("type", "text")
        if msg_type not in {"text", "image", "audio", "video", "file"}:
            return
        text = (content.get("text") or "").strip()
        attachment = content.get("attachment")
        if msg_type == "text" and not text:
            return
        if msg_type != "text" and not attachment:
            return
        doc = await database_sync_to_async(mongo.insert_message)(
            self.conversation_id, user.id, msg_type, text, attachment
        )
        payload = mongo.serialize_message(doc)
        await self.channel_layer.group_send(self.group_name, {
            "type": "chat.message",
            "message": payload,
        })

    async def chat_message(self, event):
        await self.send_json({"type": "message", "data": event["message"]})

    async def chat_typing(self, event):
        await self.send_json({"type": "typing", "user_id": event["user_id"]})

    async def chat_read(self, event):
        await self.send_json({"type": "read", "user_id": event["user_id"]})
