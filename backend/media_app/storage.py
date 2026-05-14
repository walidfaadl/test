"""S3-compatible storage helpers (works with MinIO and AWS S3)."""
from functools import lru_cache

import boto3
from botocore.client import Config
from botocore.exceptions import ClientError
from django.conf import settings


@lru_cache(maxsize=1)
def get_client():
    return boto3.client(
        "s3",
        endpoint_url=settings.S3_ENDPOINT_URL,
        aws_access_key_id=settings.S3_ACCESS_KEY,
        aws_secret_access_key=settings.S3_SECRET_KEY,
        region_name=settings.S3_REGION,
        config=Config(signature_version="s3v4"),
    )


def ensure_bucket():
    client = get_client()
    bucket = settings.S3_BUCKET
    try:
        client.head_bucket(Bucket=bucket)
    except ClientError:
        client.create_bucket(Bucket=bucket)


def upload_fileobj(file_obj, key: str, content_type: str):
    client = get_client()
    extra = {"ContentType": content_type}
    client.upload_fileobj(file_obj, settings.S3_BUCKET, key, ExtraArgs=extra)


def presigned_get_url(key: str, expires: int = 3600) -> str:
    client = get_client()
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": settings.S3_BUCKET, "Key": key},
        ExpiresIn=expires,
    )
