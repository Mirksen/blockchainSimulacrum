"""The reviewed tunnel image, read from tunnel.Dockerfile.

python3 deploy/lab/proofofwork/tunnel.py            repository@digest, as releases name it
python3 deploy/lab/proofofwork/tunnel.py --version  the version this digest is said to be
"""

import re
import sys
from pathlib import Path

SOURCE = Path(__file__).with_name("tunnel.Dockerfile")


def parse(text):
    images = [line for line in text.splitlines() if line and not line.startswith("#")]
    found = [
        re.fullmatch(r"FROM (cloudflare/cloudflared):(\d+\.\d+\.\d+)@(sha256:[0-9a-f]{64})", line)
        for line in images
    ]
    if len(found) != 1 or found[0] is None:
        raise ValueError("tunnel.Dockerfile must name one cloudflared version with its digest")
    repository, version, digest = found[0].groups()
    return f"{repository}@{digest}", version


if __name__ == "__main__":
    image, version = parse(SOURCE.read_text())
    print(version if sys.argv[1:] == ["--version"] else image)
