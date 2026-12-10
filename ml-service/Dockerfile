FROM python:3.13-slim
WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY . .
# Train a model at build time if none is saved yet
RUN [ -f models/wait_model.joblib ] || python train.py data/synthetic_opd.csv
EXPOSE 8000
# PORT is set by hosts such as Render; 8000 otherwise
CMD ["sh", "-c", "uvicorn app:app --host 0.0.0.0 --port ${PORT:-8000}"]
