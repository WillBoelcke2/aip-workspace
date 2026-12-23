#!/usr/bin/env bash
# Publica o robô das atas (função agendada das 6h). Rode no Google Cloud Shell: https://shell.cloud.google.com
#   ./tools/deploy-bot.sh        publica e mostra o passo do Admin Console
#   ./tools/deploy-bot.sh run        roda o robô das atas agora (para testar)
#   ./tools/deploy-bot.sh run seed   roda o Radar Seed agora
#   ./tools/deploy-bot.sh run backup roda o backup agora
#   ./tools/deploy-bot.sh run agenda atualiza as agendas agora
#   ./tools/deploy-bot.sh run metas  roda o robô das metas agora
#   ./tools/deploy-bot.sh run redes  lê o Instagram agora
#   ./tools/deploy-bot.sh run feedback grava agora os itens em aberto de Sugestões e erros no Drive
#   ./tools/deploy-bot.sh token      guarda o token de uma conta do Instagram (pede o nome da conta e o token; nada aparece na tela)
#   ./tools/deploy-bot.sh backups    lista os backups guardados
#   ./tools/deploy-bot.sh restore AAAA-MM-DD [id-da-pagina]   restaura uma página (e o que está dentro dela) ou, sem id, tudo
set -euo pipefail
PROJECT=aip-workspace
REGION=southamerica-east1
gcloud config set project "$PROJECT" >/dev/null
if [ "${1:-}" = "backups" ]; then
  gcloud storage ls -l "gs://$PROJECT.firebasestorage.app/backups/"; exit 0
fi
if [ "${1:-}" = "restore" ]; then
  [ -n "${2:-}" ] || { echo "Uso: ./tools/deploy-bot.sh restore AAAA-MM-DD [id-da-pagina]"; exit 1; }
  (cd functions && npm install --no-audit --no-fund >/dev/null 2>&1)
  GOOGLE_CLOUD_PROJECT="$PROJECT" node functions/restore.js "$2" "${3:-}"; exit 0
fi
if [ "${1:-}" = "token" ]; then
  gcloud services enable secretmanager.googleapis.com >/dev/null
  NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)'); SA="$NUM-compute@developer.gserviceaccount.com"
  gcloud secrets describe IG_TOKENS >/dev/null 2>&1 || gcloud secrets create IG_TOKENS --replication-policy=automatic >/dev/null
  for ROLE in roles/secretmanager.secretAccessor roles/secretmanager.secretVersionAdder; do
    gcloud secrets add-iam-policy-binding IG_TOKENS --member="serviceAccount:$SA" --role="$ROLE" >/dev/null
  done
  read -r -p "Conta do Instagram (ex.: aipathology): " ACC
  read -r -s -p "Cole o token dessa conta e aperte Enter (não aparece na tela): " TOK; echo
  [ -n "$ACC" ] && [ -n "$TOK" ] || { echo "Conta e token são obrigatórios."; exit 1; }
  CUR=$(gcloud secrets versions access latest --secret=IG_TOKENS 2>/dev/null || echo '{}')
  CUR="$CUR" ACC="$ACC" TOK="$TOK" python3 -c 'import json,os,sys,time
d=json.loads(os.environ["CUR"] or "{}"); d[os.environ["ACC"].lstrip("@").strip()]={"t":os.environ["TOK"].strip(),"at":int(time.time()*1000)}
sys.stdout.write(json.dumps(d))' | gcloud secrets versions add IG_TOKENS --data-file=- >/dev/null
  echo "Token guardado para @${ACC#@}. Contas configuradas:"
  gcloud secrets versions access latest --secret=IG_TOKENS | python3 -c 'import json,sys; print("  " + ", ".join("@"+k for k in json.load(sys.stdin)))'
  exit 0
fi
if [ "${1:-}" = "run" ]; then
  FN="atasBot"; SVC="atasbot"; [ "${2:-}" = "seed" ] && FN="seedRadar" && SVC="seedradar"
  [ "${2:-}" = "backup" ] && FN="backup" && SVC="backup"
  [ "${2:-}" = "agenda" ] && FN="calSync" && SVC="calsync"
  [ "${2:-}" = "metas" ] && FN="metasBot" && SVC="metasbot"
  [ "${2:-}" = "redes" ] && FN="redesBot" && SVC="redesbot"
  [ "${2:-}" = "feedback" ] && FN="feedbackBot" && SVC="feedbackbot"
  gcloud scheduler jobs run "firebase-schedule-$FN-$REGION" --location="$REGION"
  echo "Disparado ($FN). Aguardando 90s pelo resultado..."; sleep 90
  gcloud logging read "resource.labels.service_name=\"$SVC\" AND jsonPayload.message=\"$FN\"" --limit=1 --freshness=10m --format='json(jsonPayload)'
  exit 0
fi
echo "1/4 Ativando as APIs necessárias..."
gcloud services enable secretmanager.googleapis.com iamcredentials.googleapis.com drive.googleapis.com gmail.googleapis.com calendar-json.googleapis.com aiplatform.googleapis.com cloudscheduler.googleapis.com cloudfunctions.googleapis.com run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com eventarc.googleapis.com pubsub.googleapis.com
NUM=$(gcloud projects describe "$PROJECT" --format='value(projectNumber)')
SA="$NUM-compute@developer.gserviceaccount.com"
echo "2/4 Permitindo que a função assine pedidos em nome próprio..."
gcloud iam service-accounts add-iam-policy-binding "$SA" --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator >/dev/null
for ROLE in roles/datastore.user roles/storage.objectAdmin roles/aiplatform.user roles/cloudbuild.builds.builder roles/logging.logWriter roles/artifactregistry.writer; do
  gcloud projects add-iam-policy-binding "$PROJECT" --member="serviceAccount:$SA" --role="$ROLE" --condition=None >/dev/null
done
echo "   (aguardando 30s para as permissões valerem)"; sleep 30
echo "3/4 Publicando a função..."
(cd functions && npm install --no-audit --no-fund)
firebase deploy --only functions --project "$PROJECT" --force
CID=$(gcloud iam service-accounts describe "$SA" --format='value(oauth2ClientId)')
cat <<MSG

4/4 Publicado. Confira só na primeira vez (ou se algum robô acusar falta de permissão):
  Em https://admin.google.com/ac/owl/domainwidedelegation, o ID do cliente $CID
  precisa ter estes cinco escopos (se já estiverem lá, não mexa em nada).
  O último, drive.file, é do robô de Sugestões e erros: ele só enxerga os arquivos que ele mesmo cria.
     https://www.googleapis.com/auth/drive.meet.readonly,https://www.googleapis.com/auth/gmail.readonly,https://www.googleapis.com/auth/calendar.readonly,https://www.googleapis.com/auth/drive.readonly,https://www.googleapis.com/auth/drive.file

Depois, teste com:  ./tools/deploy-bot.sh run        (atas)
                    ./tools/deploy-bot.sh run seed   (Radar Seed)
                    ./tools/deploy-bot.sh run agenda (agendas)
                    ./tools/deploy-bot.sh run metas  (metas)
                    ./tools/deploy-bot.sh run redes  (Instagram)
                    ./tools/deploy-bot.sh run feedback (Sugestões e erros no Drive)
MSG
