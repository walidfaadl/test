from django.urls import path
from . import views

urlpatterns = [
    path("upload/", views.upload, name="media-upload"),
    path("signed-url/", views.signed_url, name="media-signed-url"),
]
