from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as DjangoUserAdmin
from django.contrib.auth.forms import UserCreationForm, UserChangeForm
from django import forms
from .models import User


class UserCreationFormCustom(UserCreationForm):
    class Meta:
        model = User
        fields = ("email", "full_name", "department", "job_title")


class UserChangeFormCustom(UserChangeForm):
    class Meta:
        model = User
        fields = "__all__"


@admin.register(User)
class UserAdmin(DjangoUserAdmin):
    add_form = UserCreationFormCustom
    form = UserChangeFormCustom
    model = User
    list_display = ("email", "full_name", "department", "job_title", "is_active", "is_staff")
    list_filter = ("is_active", "is_staff", "department")
    search_fields = ("email", "full_name", "department")
    ordering = ("email",)

    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("معلومات الموظف", {"fields": ("full_name", "department", "job_title", "avatar_url")}),
        ("الصلاحيات", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("التواريخ", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (None, {
            "classes": ("wide",),
            "fields": ("email", "full_name", "department", "job_title", "password1", "password2"),
        }),
    )
