FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1

# Build tools occasionally needed by audio plugin wheels.
RUN apt-get update && apt-get install -y --no-install-recommends \
        ffmpeg build-essential \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY pyproject.toml ./
RUN pip install --upgrade pip && pip install -e .
COPY . .

# Prefetch model weights (Silero VAD, turn detector) so the first call doesn't
# pay a cold download. Tolerant of offline builds — the models also lazy-load
# at runtime if this is skipped.
RUN python agent.py download-files || true

CMD ["python", "agent.py", "start"]
