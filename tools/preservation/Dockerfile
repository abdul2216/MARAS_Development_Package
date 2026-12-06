FROM postgres:17-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends python3 python3-cryptography && rm -rf /var/lib/apt/lists/*
WORKDIR /opt/backup
COPY backup.py .
USER postgres
ENTRYPOINT ["python3","-u","/opt/backup/backup.py"]
