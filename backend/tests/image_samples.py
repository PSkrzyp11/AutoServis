from io import BytesIO

from PIL import ExifTags, Image

GPS_LATITUDE = (52.0, 13.0, 47.0)
GPS_LONGITUDE = (21.0, 0.0, 42.0)
ROTATED_RIGHT_ORIENTATION = 6
CAMERA_MODEL = "Pixel Test Camera"
METADATA_KEYS = frozenset({"exif", "xmp", "icc_profile"})


def jpeg_with_location(width: int, height: int, orientation: int | None = None) -> bytes:
    image = Image.new("RGB", (width, height), color=(200, 40, 40))
    exif = Image.Exif()
    exif[ExifTags.Base.Model] = CAMERA_MODEL
    if orientation is not None:
        exif[ExifTags.Base.Orientation] = orientation
    exif[ExifTags.Base.GPSInfo] = {
        ExifTags.GPS.GPSLatitudeRef: "N",
        ExifTags.GPS.GPSLatitude: GPS_LATITUDE,
        ExifTags.GPS.GPSLongitudeRef: "E",
        ExifTags.GPS.GPSLongitude: GPS_LONGITUDE,
    }
    buffer = BytesIO()
    image.save(buffer, format="JPEG", exif=exif)
    return buffer.getvalue()


def transparent_png(width: int, height: int) -> bytes:
    image = Image.new("RGBA", (width, height), color=(0, 120, 200, 90))
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def huge_png(width: int, height: int) -> bytes:
    image = Image.new("1", (width, height))
    buffer = BytesIO()
    image.save(buffer, format="PNG")
    return buffer.getvalue()


def gif(width: int, height: int) -> bytes:
    image = Image.new("P", (width, height))
    buffer = BytesIO()
    image.save(buffer, format="GIF")
    return buffer.getvalue()


def has_location(data: bytes) -> bool:
    with Image.open(BytesIO(data)) as image:
        return bool(image.getexif().get_ifd(ExifTags.IFD.GPSInfo))


def metadata_keys(data: bytes) -> set[str]:
    with Image.open(BytesIO(data)) as image:
        keys = {key for key in image.info if isinstance(key, str)} & METADATA_KEYS
        if image.getexif():
            keys.add("exif")
        return keys
