from django.contrib import admin
from django.urls import path, include
from django.views.generic import TemplateView
from django.contrib.auth.decorators import login_required

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/accounts/", include("accounts.urls")),
    path("api/chat/", include("chat.urls")),
    path("api/media/", include("media_app.urls")),
    path("login/", TemplateView.as_view(template_name="login.html"), name="login"),
    path("chat/", login_required(TemplateView.as_view(template_name="chat.html")), name="chat"),
    path("", TemplateView.as_view(template_name="index.html"), name="index"),
]
