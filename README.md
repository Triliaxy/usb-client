# USB Client

Usage personnel. Version Windows x64 non officielle dérivée de [T3 Code](https://github.com/pingdotgg/t3code), sans affiliation ni soutien de T3 Tools.

[Télécharger le ZIP Windows x64](https://github.com/Triliaxy/usb-client/releases/latest/download/USB-Client-win-x64.zip) · [Versions et empreintes](https://github.com/Triliaxy/usb-client/releases/latest)

Extraire le ZIP entièrement dans un dossier vide puis lancer **launch.bat**. Utiliser un PC de confiance. La phrase du coffre protège les identifiants. Le reste du profil peut contenir des données lisibles. Se connecter par e-mail ou clé d’accès si le compte le permet. Les retours OAuth externes ne sont pas pris en charge. Une nouvelle approbation peut être demandée sur un autre PC.

Pour passer de l’édition USB2 à celle-ci, fermer le client et sauvegarder le dossier Data. Placer une copie complète de ce dossier dans la nouvelle édition, à la place du dossier Data vide. Garder l’original jusqu’à vérification. Ne pas importer de profil installé.

Le client vérifie les mises à jour de ce dépôt après déverrouillage. En cas d’acceptation, attendre la fin du remplacement avant de retirer la clé. La version précédente reste dans un dossier App.previous-… et Data reste en place. Pour revenir en arrière, fermer le client et remettre le dossier précédent sous le nom App.

Si la clé est perdue, révoquer les sessions et les appareils approuvés. Si la phrase est oubliée, conserver le dossier et repartir sur un profil neuf. Aucune récupération de la phrase.

La compilation Windows utilise le tag stable, ses dépendances et les ressources Windows correspondantes. Le workflow s’arrête si le patch, l’intégrité du paquet ou les tests échouent. L’exécutable Electron générique n’a pas de signature Authenticode de cet auteur. Les politiques Windows peuvent empêcher le démarrage.
