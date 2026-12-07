from pathlib import Path
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status


PRODUCT_IMAGE_DIRECTORY = Path(__file__).resolve().parents[2] / "uploads" / "products"
MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024

_IMAGE_FORMATS = {
    "image/jpeg": (".jpg", lambda data: data.startswith(b"\xff\xd8\xff")),
    "image/png": (".png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    "image/webp": (
        ".webp",
        lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP",
    ),
    "image/gif": (
        ".gif",
        lambda data: data.startswith((b"GIF87a", b"GIF89a")),
    ),
}


async def save_product_image(image: UploadFile) -> tuple[str, Path]:
    content_type = (image.content_type or "").lower().split(";")[0].strip()
    image_format = _IMAGE_FORMATS.get(content_type)
    if image_format is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Ảnh phải có định dạng JPEG, PNG, WEBP hoặc GIF.",
        )
    if image.size is not None and image.size > MAX_PRODUCT_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh không được lớn hơn 5 MB.")

    content = await image.read(MAX_PRODUCT_IMAGE_BYTES + 1)
    if not content:
        raise HTTPException(status_code=422, detail="File ảnh đang trống.")
    if len(content) > MAX_PRODUCT_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Ảnh không được lớn hơn 5 MB.")
    extension, validate_signature = image_format
    if not validate_signature(content):
        raise HTTPException(status_code=415, detail="Nội dung file không khớp với định dạng ảnh.")

    PRODUCT_IMAGE_DIRECTORY.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}{extension}"
    image_path = PRODUCT_IMAGE_DIRECTORY / filename
    image_path.write_bytes(content)
    return f"/uploads/products/{filename}", image_path
