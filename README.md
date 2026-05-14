# منظومة التراسل الداخلية للمؤسسة

تطبيق دردشة داخلية لموظفي المؤسسة. الإدارة فقط تنشئ الحسابات (لا يوجد تسجيل ذاتي). يدعم:

- محادثات فردية وجماعية
- رسائل نصية، صور، فيديو، تسجيلات صوتية، وملفات
- مصادقة بالبريد الإلكتروني وكلمة المرور
- لوحة إدارة لإنشاء/تعطيل الحسابات
- WebSocket للحظة-بلحظة (typing, read receipts, real-time messages)

## البنية التقنية

| المكون | التقنية |
|--------|--------|
| Backend | Django 5 + Django REST Framework + Channels (ASGI/Daphne) |
| Realtime | Django Channels عبر Redis |
| Auth/Users | Django Auth + SQLite (مستخدمون، جلسات، صلاحيات) |
| Messages | MongoDB (محادثات ورسائل) |
| Media | تخزين S3-متوافق (MinIO محليًا، AWS S3 إنتاجيًا) |
| Frontend (Web) | HTML/CSS/Vanilla JS |
| Mobile (لاحقًا) | React Native / Flutter يستهلك نفس REST + WebSocket |

> **لماذا قاعدتان؟** Django auth/admin مرتبط بقواعد SQL، فاحتفظنا بها على SQLite/Postgres. الرسائل تناسب MongoDB طبيعيًا كوثائق، فأعطيناها MongoDB.

## التشغيل عبر Docker

```bash
cp .env.example .env
docker compose up --build
```

ثم في نافذة أخرى أنشئ مستخدم إدارة:

```bash
docker compose exec backend python manage.py createsuperuser
```

افتح:
- الموقع: http://localhost:8000/
- لوحة الإدارة: http://localhost:8000/admin/ (ينشئ حسابات الموظفين)
- MinIO console: http://localhost:9001/ (minioadmin / minioadmin)

## التشغيل المحلي بدون Docker

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python manage.py makemigrations accounts chat media_app
python manage.py migrate
python manage.py createsuperuser
daphne -b 0.0.0.0 -p 8000 config.asgi:application
```

تأكد من تشغيل MongoDB وRedis وMinIO محليًا (أو عبر `docker compose up mongo redis minio`).

## مخطط الـ API

### المصادقة
- `POST /api/accounts/login/` — `{email, password}` → `{token, user}`
- `POST /api/accounts/logout/`
- `GET  /api/accounts/me/`
- `GET  /api/accounts/users/` — قائمة الموظفين النشطين

### إدارة الحسابات (مسؤول فقط)
- `GET  /api/accounts/admin/users/`
- `POST /api/accounts/admin/users/` — `{email, full_name, department, job_title, password}`
- `GET/PUT/DELETE /api/accounts/admin/users/<id>/` (الحذف = تعطيل)

### المحادثات
- `GET  /api/chat/conversations/`
- `POST /api/chat/conversations/direct/` — `{user_id}`
- `POST /api/chat/conversations/group/` — `{title, participant_ids: []}`
- `GET  /api/chat/conversations/<id>/messages/?limit=50&before=<msgId>`
- `POST /api/chat/conversations/<id>/messages/send/` — `{type, text, attachment}`
- `POST /api/chat/conversations/<id>/read/`

### الوسائط
- `POST /api/media/upload/` — multipart `file` → `{key, url, kind, content_type, size, name}`
- `GET  /api/media/signed-url/?key=...`

### WebSocket
- `ws://host/ws/chat/<conversation_id>/?token=<auth-token>`
- رسائل العميل: `{action:"message", type:"text|image|...", text?, attachment?}`، `{action:"typing"}`, `{action:"read"}`
- رسائل الخادم: `{type:"message", data:{...}}`, `{type:"typing", user_id}`, `{type:"read", user_id}`

## هيكل المشروع

```
backend/
  config/        إعدادات Django + ASGI + URL routes
  accounts/      User model مخصص + admin + REST endpoints
  chat/          محادثات/رسائل MongoDB + WebSocket consumer + token auth middleware
  media_app/     رفع الملفات إلى S3/MinIO
frontend/
  index.html, login.html, chat.html
  static/css, static/js
docker-compose.yml, .env.example
```

## ملاحظات أمنية للإنتاج

- بدّل `DJANGO_SECRET_KEY` و`DJANGO_DEBUG=0`
- اضبط `DJANGO_ALLOWED_HOSTS` بشكل صريح
- استخدم HTTPS (TLS termination قبل Daphne)
- استبدل MinIO بـ AWS S3 وضع IAM policy صارم
- فعّل MongoDB authentication
- ضع Daphne خلف Nginx
- أضف rate limiting (django-ratelimit)

## الخطوات التالية

- [ ] حالة "متصل/غير متصل" وآخر ظهور
- [ ] إشعارات push (FCM للجوال، Web Push للويب)
- [ ] تطبيق React Native يستهلك نفس الـ API
- [ ] تشفير end-to-end (Signal Protocol) — اختياري
- [ ] بحث في الرسائل
- [ ] حذف/تعديل الرسائل
