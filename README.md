# AGgames

Launcher z grami Agamuhy na Windows: sklep, biblioteka, konto i granie. Wszystko za darmo.

## Pobieranie
Najnowszy instalator: **Releases → AGgames-Setup-x.x.x.exe**.

## Jak dodać nową grę
Dopisz blok do `games.json` (zrzuty ekranu wrzuć do folderu `img`). Launcher pobiera ten plik z GitHuba przy każdym starcie, więc nowa gra pojawia się bez aktualizacji programu.

Żeby dało się w nią grać z launchera, gra musi mieć wersję w jednym pliku HTML w wydaniu na GitHubie. Wpisz ją w polu `web`: `{ "repo": "wlasciciel/repo", "asset": "plik.html" }`.

## Budowanie instalatora
Zakładka **Actions → Build Windows launcher → Run workflow**. Gotowy `.exe` pojawi się w **Releases**.
