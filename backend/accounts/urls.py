from django.urls import path
from . import views

urlpatterns = [
    path("login/", views.login_view, name="api-login"),
    path("logout/", views.logout_view, name="api-logout"),
    path("me/", views.MeView.as_view(), name="api-me"),
    path("users/", views.UserListView.as_view(), name="api-users"),
    path("admin/users/", views.AdminUserViewSet.as_view(), name="api-admin-users"),
    path("admin/users/<int:pk>/", views.AdminUserDetail.as_view(), name="api-admin-user-detail"),
]
