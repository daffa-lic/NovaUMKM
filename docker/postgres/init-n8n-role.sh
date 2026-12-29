#!/bin/sh

# PostgreSQL menjalankan skrip ini hanya saat volume datanya diinisialisasi.
(
  set -eu
  psql --no-psqlrc --set ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
\getenv app_user NOVAUMKM_POSTGRES_APP_USER
\getenv app_password NOVAUMKM_POSTGRES_APP_PASSWORD
\getenv app_database POSTGRES_DB
CREATE ROLE :"app_user" WITH LOGIN PASSWORD :'app_password';
ALTER DATABASE :"app_database" OWNER TO :"app_user";
SQL
)
