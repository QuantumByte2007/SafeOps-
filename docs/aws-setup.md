# Configuration AWS de Tiko

Livrable de A2-1 (CYBER-582), story CLOUD-US2 (CYBER-624).

## Compte

- Compte créé avec la **nouvelle expérience AWS** (comptes par projet, AWS Builder ID), **Free Plan**.
- Le projet **Tiko** a son propre identifiant de compte AWS. Il partage les **100 USD de crédits** avec
  un autre projet du même compte Builder ID.
- Le Free Plan s'arrête après 6 mois ou quand les crédits sont épuisés : le compte est alors suspendu,
  puis effacé au bout de 90 jours sans passage au Paid Plan.
- Ce qui n'est pas disponible sur ce compte : GuardDuty, IAM Identity Center, Organizations, le choix
  de la région. Les fonctions avancées ne doivent pas être activées : c'est irréversible et cela
  supprime la limite de dépense.

## Région

**eu-north-1 (Stockholm).** Elle est imposée par AWS d'après le pays de l'adresse de contact et ne
peut pas être changée. Vérification : AWS Settings > Project > Overview > Additional Info > Region.
Toutes les racines Terraform l'utilisent par défaut (variable `region`).

## Accès

- Pas d'utilisateur root : le compte appartient à l'AWS Builder ID de la personne qui l'a créé ; la MFA se règle sur ce Builder ID.
- Chaque membre qui touche AWS est **invité au projet Tiko** depuis AWS Settings > Team, avec son propre
  AWS Builder ID. Personne ne partage d'identifiants.
- Les membres invités ont un accès administrateur au projet, sans accès à la facturation ni à la
  limite de dépense. On ne peut pas restreindre leurs droits par service.
- Accès en ligne de commande : `aws login` (AWS CLI 2.32 ou plus), sans clé d'accès. Les utilisateurs
  IAM ne servent qu'à l'accès programmatique.

## Accès de la CI (A2-4)

Jira prévoit un rôle OIDC sans clé stockée. Le compte n'a pas la page « Identity providers » : GitHub Actions utilise
donc l'utilisateur IAM `github-actions-terraform` avec une clé d'accès. C'est un écart de sécurité à citer dans le
rapport : une clé longue durée reste valable tant qu'on ne la supprime pas.

- **Droits nécessaires :** envoyer des images dans les dépôts ECR `tiko/*`, rien d'autre. C'est la politique
  `tiko-ecr-push`, créée par `infra/terraform/bootstrap/ci.tf`.
- **Clé :** créée à la main et collée directement dans les secrets du dépôt GitHub (`AWS_ACCESS_KEY_ID`,
  `AWS_SECRET_ACCESS_KEY`). Jamais dans un fichier, un message ou l'état Terraform.
- **Région :** `eu-north-1` dans le workflow. Le compte refuse les autres régions, même avec les bons droits.
- **Rotation :** au moins à la fin de chaque sprint, et tout de suite en cas de doute. Créer la nouvelle clé, mettre à
  jour les deux secrets GitHub, vérifier un workflow, puis désactiver et supprimer l'ancienne.

## Budget

- Budget mensuel `tiko-monthly`, créé par Terraform dans `infra/terraform/bootstrap` avant toute autre
  ressource.
- Montant par défaut : 50 USD (variable `monthly_budget_usd`).
- Alertes e-mail à 50 %, 80 % et 100 % du montant, envoyées à toute l'équipe (variable
  `budget_alert_emails`, dans `terraform.tfvars`, hors Git).
- Les dépenses payées par les crédits sont comptées : sinon aucune alerte ne partirait pendant que les
  crédits s'épuisent.
- Les alertes préviennent avec un délai et n'arrêtent rien. Le vrai garde-fou reste la destruction de
  l'environnement après chaque session (A2-9).

**Test (A2-1).** Mettre `monthly_budget_usd = 1` dans `terraform.tfvars`, appliquer, attendre l'e-mail
d'alerte, puis remettre le montant réel et appliquer de nouveau. AWS évalue les budgets quelques fois
par jour : l'e-mail peut mettre plusieurs heures à arriver.

## E-mails (CYBER-634)

Sur AWS, Amazon SES remplace Mailpit. En local, Mailpit reste utilisé.

1. `infra/terraform/bootstrap/ses.tf` déclare le domaine dans SES et pose ses 3 enregistrements DKIM dans la zone DNS.
   AWS vérifie ensuite le domaine tout seul, en 72 heures au plus.
2. Créer l'utilisateur SMTP à la main : console SES > **SMTP settings** > **Create SMTP credentials**, nom
   `tiko-ses-smtp`. Le mot de passe n'est affiché qu'une fois. Il ne passe ni par Git, ni par l'état Terraform.
3. Ranger les deux valeurs dans le secret `tiko/production/ses`, sous `TIKO_SMTP_USER` et `TIKO_SMTP_PASSWORD`
   (CYBER-626).

**Sandbox :** tant qu'AWS n'a pas accepté la demande de sortie, le compte envoie 200 e-mails par jour, et seulement vers
des adresses vérifiées. Pour une démonstration : console SES > **Identities** > **Create identity** > **Email address**,
pour chaque destinataire.

## Audit (A2-6)

- Le trail CloudTrail `tiko-audit` (`infra/terraform/security`) enregistre qui a fait quoi dans le compte, toutes régions
  comprises, et les accès aux fichiers d'état Terraform.
- Les journaux sont signés, chiffrés et gardés 365 jours dans un bucket privé. Sans ce trail, AWS ne montre que les
  90 derniers jours.
- Pas de GuardDuty : le compte le refuse. C'est un écart à citer dans le rapport.

## Tags

Posés sur toutes les ressources par `default_tags` du fournisseur AWS, dans chaque racine :

| Tag | Valeur |
|---|---|
| `project` | `tiko` |
| `owner` | personne responsable de la ressource |
| `env` | `dev` |

## Socle permanent

Ces ressources de `bootstrap` et de `security` restent quand l'environnement est détruit (A2-9) :

| Ressource | Pourquoi elle reste | Coût |
|---|---|---|
| Bucket S3 de l'état Terraform | il contient l'état de toutes les autres racines | stockage de quelques Ko |
| Clé KMS de l'état | elle chiffre ce bucket | facturée au mois |
| Zone DNS Route 53 (si `domain_name` est renseigné) | recréée, elle changerait de serveurs de noms et casserait la délégation chez le registraire | 0,50 USD par mois |
| Domaine d'envoi SES et ses enregistrements DKIM | recréé, il faudrait attendre de nouveau sa vérification | gratuit (seuls les e-mails envoyés sont facturés) |
| Trail CloudTrail, son bucket et sa clé KMS (`security`) | il doit tracer aussi la création et la destruction de l'environnement | environ 1 USD par mois (clé KMS) |
| Budget `tiko-monthly` | il doit surveiller toutes les sessions | gratuit (budget sans action automatique) |
