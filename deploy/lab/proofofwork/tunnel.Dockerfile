# Never built: the tunnel runs as Cloudflare ships it. The one place that names its version, in a
# form Dependabot reads and raises. tunnel.py hands it to the workflow and the release declaration.
FROM cloudflare/cloudflared:2026.12.2@sha256:1984c699f48667554b8249e4f4953bf3d217ec20a9f6974a3770fb79712087e4
