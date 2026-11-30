from io import BytesIO

import pytest
from PIL import Image

from app.services.image_processing import (
    FULL_IMAGE_MAX_SIDE,
    THUMBNAIL_MAX_SIDE,
    InvalidImageError,
    process_image,
)
from tests.image_samples import (
    ROTATED_RIGHT_ORIENTATION,
    gif,
    has_location,
    huge_png,
    jpeg_with_location,
    metadata_keys,
    transparent_png,
)


def open_webp(data: bytes) -> Image.Image:
    image = Image.open(BytesIO(data))
    assert image.format == "WEBP"
    return image


def test_removes_location_and_other_metadata() -> None:
    original = jpeg_with_location(640, 480)
    assert has_location(original)

    processed = process_image(original)

    assert metadata_keys(processed.image) == set()
    assert metadata_keys(processed.thumbnail) == set()
    assert (processed.width, processed.height) == (640, 480)


def test_applies_the_camera_orientation_before_removing_it() -> None:
    processed = process_image(jpeg_with_location(400, 300, ROTATED_RIGHT_ORIENTATION))

    assert (processed.width, processed.height) == (300, 400)
    assert open_webp(processed.image).size == (300, 400)


def test_resizes_large_photos_and_builds_a_thumbnail() -> None:
    processed = process_image(jpeg_with_location(4000, 3000))

    assert max(processed.width, processed.height) == FULL_IMAGE_MAX_SIDE
    assert max(open_webp(processed.thumbnail).size) == THUMBNAIL_MAX_SIDE
    assert len(processed.thumbnail) < len(processed.image)


def test_keeps_transparency_of_png_images() -> None:
    processed = process_image(transparent_png(200, 100))

    assert open_webp(processed.image).mode == "RGBA"


@pytest.mark.parametrize(
    "data",
    [
        pytest.param(b"%PDF-1.7 definitely not a photo", id="not-an-image"),
        pytest.param(gif(20, 20), id="unsupported-format"),
        pytest.param(huge_png(7000, 6000), id="too-many-pixels"),
        pytest.param(jpeg_with_location(64, 64)[:200], id="truncated"),
    ],
)
def test_rejects_files_that_are_not_safe_photos(data: bytes) -> None:
    with pytest.raises(InvalidImageError):
        process_image(data)
