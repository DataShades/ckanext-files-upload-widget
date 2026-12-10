"""Sample files for the demo, made in memory: no binaries in the repository.

Plain data, no CKAN imports. The sizes are picked so that the uploads take a
moment on a throttled connection and the progress bars show.
"""

from __future__ import annotations

import json
import random
import struct
import zlib
from dataclasses import dataclass


@dataclass(frozen=True)
class SampleFile:
    name: str
    mime: str
    data: bytes

    def payload(self) -> dict[str, str | bytes]:
        """For Playwright's ``set_files``/``set_input_files``."""
        return {"name": self.name, "mimeType": self.mime, "buffer": self.data}


def csv_table(rows: int, seed: int = 1) -> bytes:
    rnd = random.Random(seed)
    stations = ["North Ridge", "Old Mill", "Harbour", "Pine Creek", "East Gate", "Saltmarsh"]
    lines = ["respondent_id,station,date,visits_per_month,satisfaction,comment"]
    lines += [
        f"{i:06d},{rnd.choice(stations)},2026-{rnd.randint(1, 12):02d}-{rnd.randint(1, 28):02d},"
        f"{rnd.randint(0, 30)},{rnd.randint(1, 5)},{rnd.choice(['', 'More benches', 'Great trails', 'Needs parking'])}"
        for i in range(1, rows + 1)
    ]
    return ("\n".join(lines) + "\n").encode()


def json_document(records: int, seed: int = 2) -> bytes:
    rnd = random.Random(seed)
    data = [
        {
            "station": f"ST-{i:04d}",
            "lat": round(rnd.uniform(-38.5, -37.5), 5),
            "lon": round(rnd.uniform(144.5, 145.5), 5),
            "readings": [round(rnd.uniform(0, 40), 2) for _ in range(24)],
        }
        for i in range(records)
    ]
    return json.dumps(data, indent=2).encode()


def png_image(width: int, height: int, seed: int = 3, hue: tuple[int, int, int] = (11, 181, 204)) -> bytes:
    """A gradient with grain: looks like a photo thumbnail, doesn't compress to nothing."""
    rnd = random.Random(seed)
    r0, g0, b0 = hue
    raw = bytearray()
    for y in range(height):
        raw.append(0)  # no filter
        shade = 0.35 + 0.65 * y / height
        for x in range(width):
            light = 0.6 + 0.4 * x / width
            grain = rnd.randint(-18, 18)
            raw += bytes(max(0, min(255, int(c * shade * light) + grain)) for c in (r0, g0, b0))

    def chunk(kind: bytes, body: bytes) -> bytes:
        return struct.pack(">I", len(body)) + kind + body + struct.pack(">I", zlib.crc32(kind + body))

    header = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 6))
        + chunk(b"IEND", b"")
    )


def pdf_document(title: str, paragraphs: int = 40) -> bytes:
    """A valid one-page PDF with some text."""
    text = " ".join(["(" + title + ") Tj T*"] + ["(Lorem data, sampled and documented.) Tj T*"] * paragraphs)
    content = f"BT /F1 12 Tf 14 TL 72 760 Td {text} ET".encode()
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R"
        b" /Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n" % len(content) + content + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = []
    for number, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n" % number + body + b"\nendobj\n"
    xref = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objects) + 1)
    out += b"".join(b"%010d 00000 n \n" % offset for offset in offsets)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objects) + 1, xref)
    return bytes(out)


# The cover image: a single-file field that takes images up to 2 MiB.
COVER = SampleFile("park-entrance.png", "image/png", png_image(640, 400, seed=7, hue=(64, 160, 90)))

# Selected together for the Attachments field. Four files with three uploads at a
# time: the fourth one waits for its turn.
BATCH = [
    SampleFile("visitor-survey-2026.csv", "text/csv", csv_table(60_000)),
    SampleFile("sensor-readings.json", "application/json", json_document(4_000)),
    SampleFile("trail-photo.png", "image/png", png_image(720, 480, seed=11)),
    SampleFile("methodology.pdf", "application/pdf", pdf_document("Survey methodology")),
]

# Uploaded "earlier" by the demo user: what the media gallery shows.
GALLERY = [
    SampleFile("budget-2025.csv", "text/csv", csv_table(300, seed=21)),
    SampleFile("budget-2026.csv", "text/csv", csv_table(300, seed=22)),
    SampleFile("park-boundaries.pdf", "application/pdf", pdf_document("Park boundaries")),
    SampleFile("ranger-station.png", "image/png", png_image(320, 200, seed=23, hue=(180, 120, 60))),
    SampleFile("station-list.json", "application/json", json_document(40, seed=24)),
]
