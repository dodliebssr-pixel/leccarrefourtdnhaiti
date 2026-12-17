# LeCarrefour: Elegance Defined

"Crée un site web d'exception pour 'LeCarrefour', un complexe événementiel de prestige situé à Trou-du-Nord, Haïti. L'esthétique doit incarner le 'Quiet Luxury' : une palette de couleurs blanc cassé, gris charbon et or champagne, avec une typographie Serif raffinée (ex: Playfair Display) pour les titres et Sans-Serif moderne pour le corps.

Structure & Sections :

Accueil Immersif : Hero section avec un message fort sur l'élégance et la discrétion.

Portfolio Interactif : Galerie triable par types d'événements : 'Célébrations' (Mariage, Fiançailles, Anniversaire) et 'Business' (Formation, Réunion d'affaires).

Hommage & Dignité : Une section sobre et respectueuse dédiée aux services de funérailles.

Rental Collection : Vitrine haut de gamme pour la location d'articles de décoration.

Paiement & Réservation : Intégration d'un tunnel de paiement sécurisé multi-devises (Stripe/PayPal et solutions locales haïtiennes) avec un design mobile-first fluide.

Contact & Accès : Carte interactive (Ravines Charles Roucou, Route Pillette), bouton WhatsApp flottant et liens vers les réseaux sociaux.

Expérience Utilisateur : Navigation fluide, animations au scroll délicates, et temps de chargement ultra-rapide."

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://lecarrefour-elegance-ha.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/b2dd195e-5642-4f69-81ab-8556016a74bf).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```

## Administration et statistiques

Les routes d'administration sont `/admin/login` et `/admin/dashboard`. Elles utilisent les comptes email/mot de passe de Supabase Auth. Aucun lien vers l'administration n'est ajouté au menu public.

Les statistiques sont enregistrées dans MySQL. Configurez `MYSQL_URL` comme variable d'environnement serveur (jamais avec le préfixe `VITE_`), puis appliquez le schéma :

```powershell
npm run db:migrate:mysql
```

Créer ou choisir un utilisateur dans Supabase Auth, puis lui attribuer le rôle dans `app_metadata` depuis l'éditeur SQL Supabase en remplaçant l'adresse ci-dessous :

```sql
update auth.users
set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
where email = 'admin@example.com';
```

La requête doit modifier exactement un utilisateur. Déconnecter puis reconnecter ce compte pour renouveler son JWT. Le rôle `app_metadata` ne peut pas être modifié par l'utilisateur depuis le navigateur. Les lectures MySQL des statistiques sont protégées par le middleware serveur qui vérifie ce rôle; les identifiants MySQL ne sont jamais envoyés au navigateur.

Les visites utilisent un identifiant aléatoire conservé au maximum 12 mois, sans IP, email ni données de formulaire. Le pays et la ville ne sont enregistrés que si l'hébergeur transmet les en-têtes géographiques Cloudflare ou Vercel; sinon ces champs restent vides.

