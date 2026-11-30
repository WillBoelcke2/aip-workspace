# Regra de anexos: o arquivo segue o acesso da página

Proposta de 30/11/2026. **Não publicada e não testada em emulador.** Este ramo (`regras-anexos`) traz a regra nova do Storage e uma linha no app; o `main` continua com a regra antiga.

## O problema

Hoje `storage.rules` deixa qualquer conta do domínio ler, listar e apagar qualquer arquivo em `files/`, inclusive anexo de página restrita. Quem não enxerga a página não recebe o link do anexo pelo app, mas consegue listar a pasta pelo SDK do Firebase e baixar ou apagar o arquivo.

Tamanho do risco em 30/11/2026: o workspace tem 1 anexo, em página aberta, e 474 páginas restritas. A regra é preventiva.

## O que muda

| Operação | Hoje | Com a regra nova |
|---|---|---|
| Ler pelo SDK (`get`) | qualquer conta do domínio | quem enxerga a página, ou administrador |
| Listar (`list`) | qualquer conta do domínio | ninguém (o app não lista) |
| Enviar | qualquer conta do domínio, até 25 MB | quem edita e enxerga a página, até 25 MB |
| Apagar | qualquer conta do domínio | quem edita e enxerga a página, ou administrador (o app não apaga) |

O app não muda para quem usa: ele só envia o arquivo e guarda o link.

## O que a regra não fecha

O link guardado na página (`getDownloadURL`) leva um token. Quem tem esse link abre o arquivo sem passar pela regra, como já é hoje. A proteção do link é a própria página: só quem lê a página no Firestore o vê. Se um link vazar, o remédio é revogar o token do arquivo no console do Storage.

## Limites e custo

- O Storage lê no máximo 2 documentos do Firestore por avaliação. A regra usa exatamente dois: a página e o registro de quem pede em `members`. Por isso o dono do workspace precisa ter o papel de administrador gravado em `members` (hoje ele é dono por `settings/owner` e não tem papel gravado). A linha nova no `index.html` grava esse papel no próximo login do dono.
- Cada leitura conta na cota e na fatura do Firestore: no máximo 2 leituras por envio de arquivo.
- Só o banco `(default)` é lido.

## Ordem para publicar

1. Juntar este ramo ao `main` (trocar o número de `BUILD` e o `version.txt`, como em toda publicação) e esperar o GitHub Pages.
2. O dono (Will) abre o Workspace uma vez. Conferir no console do Firestore que `members/<e-mail do dono>` ficou com `role: "admin"`.
3. No console do Firebase, Storage, aba Regras: colar o conteúdo de `storage.rules` e publicar. Na primeira vez o console pede para liberar a leitura do Firestore pelas regras do Storage; aceitar.
4. Testar, com uma conta que não é administradora:
   - colar uma imagem em uma página aberta: deve enviar;
   - colar uma imagem em uma página restrita em que a conta está: deve enviar;
   - a imagem que já existia continua aparecendo;
   - no console do navegador, `firebase.storage().ref("files").listAll()` deve falhar com `storage/unauthorized`.
5. Testar com o dono: colar uma imagem em uma página restrita em que ele não está na lista de acesso; deve enviar.

## Como voltar atrás

Colar de volta a regra antiga na mesma aba e publicar:

```
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    function membro() {
      return request.auth != null
        && request.auth.token.email_verified == true
        && request.auth.token.email.matches('.*@aipathology[.]com[.]br$');
    }
    match /files/{caminho=**} {
      allow read, delete: if membro();
      allow create, update: if membro() && request.resource.size < 25 * 1024 * 1024;
    }
  }
}
```

## Pontos para o revisor olhar

- A regra supõe que `firestore.get()` devolve `null` para documento que não existe. Se em vez disso a avaliação falhar, o efeito é negar: envio em página que ainda não foi gravada (menos de 1 segundo depois de criada) e pedido de conta sem registro em `members`. Os dois casos são raros, e o segundo não acontece com quem já entrou no app.
- Anexos gravados fora de `files/<id da página>/<arquivo>` deixam de ser alcançados pelo SDK. Em 30/11/2026 não havia nenhum.
- A pasta `backups/` continua sem regra, portanto fechada para o app; o robô de backup usa a conta de serviço e não passa pelas regras.
