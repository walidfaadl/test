from django.urls import path
from . import views

urlpatterns = [
    path("conversations/", views.list_conversations, name="conversations"),
    path("conversations/direct/", views.open_direct, name="open-direct"),
    path("conversations/group/", views.create_group, name="create-group"),
    path("conversations/<str:conversation_id>/messages/", views.list_messages_view, name="list-messages"),
    path("conversations/<str:conversation_id>/messages/send/", views.post_message, name="post-message"),
    path("conversations/<str:conversation_id>/read/", views.mark_conversation_read, name="mark-read"),
]
