from dataclasses import dataclass
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

ACCEPTED_FORMATS = frozenset({"JPEG", "PNG", "WEBP"})
MAX_IMAGE_PIXELS = 40_000_000
FULL_IMAGE_MAX_SIDE = 2048
THUMBNAIL_MAX_SIDE = 480
FULL_IMAGE_QUALITY = 82
THUMBNAIL_QUALITY = 72
OUTPUT_FORMAT = "WEBP"
OUTPUT_CONTENT_TYPE = "image/webp"
OPAQUE_MODE = "RGB"
TRANSPARENT_MODE = "RGBA"
ALPHA_BAND = "A"
TRANSPARENCY_INFO_KEY = "transparency"
FIRST_FRAME = 0
WEBP_ENCODER_METHOD = 4


class InvalidImageError(Exception):
    pass


@dataclass(frozen=True)
class ProcessedImage:
    image: bytes
    thumbnail: bytes
    width: int
    height: int


def _has_transparency(image: Image.Image) -> bool:
    return ALPHA_BAND in image.getbands() or TRANSPARENCY_INFO_KEY in image.info


def _open(data: bytes) -> Image.Image:
    try:
        image = Image.open(BytesIO(data))
    except (UnidentifiedImageError, OSError, Image.DecompressionBombError) as error:
        raise InvalidImageError("The file is not a supported image") from error
    if image.format not in ACCEPTED_FORMATS:
        raise InvalidImageError("Only JPEG, PNG and WebP images are accepted")
    width, height = image.size
    if width * height > MAX_IMAGE_PIXELS:
        raise InvalidImageError("The image has too many pixels")
    try:
        image.seek(FIRST_FRAME)
        image.load()
    except (OSError, SyntaxError, ValueError, Image.DecompressionBombError) as error:
        raise InvalidImageError("The image data is damaged") from error
    return image


def _without_metadata(image: Image.Image) -> Image.Image:
    oriented = ImageOps.exif_transpose(image)
    mode = TRANSPARENT_MODE if _has_transparency(oriented) else OPAQUE_MODE
    converted = oriented.convert(mode)
    return Image.frombytes(mode, converted.size, converted.tobytes())


def _encode(image: Image.Image, max_side: int, quality: int) -> bytes:
    resized = image.copy()
    resized.thumbnail((max_side, max_side), Image.Resampling.LANCZOS)
    buffer = BytesIO()
    resized.save(buffer, format=OUTPUT_FORMAT, quality=quality, method=WEBP_ENCODER_METHOD)
    return buffer.getvalue()


def process_image(data: bytes) -> ProcessedImage:
    clean = _without_metadata(_open(data))
    full = _encode(clean, FULL_IMAGE_MAX_SIDE, FULL_IMAGE_QUALITY)
    thumbnail = _encode(clean, THUMBNAIL_MAX_SIDE, THUMBNAIL_QUALITY)
    with Image.open(BytesIO(full)) as encoded:
        width, height = encoded.size
    return ProcessedImage(image=full, thumbnail=thumbnail, width=width, height=height)
