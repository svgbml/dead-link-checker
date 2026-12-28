# Dodelinkchecker

Laat zien welke links in de README's van al je openbare GitHub-repositories dood of verhuisd zijn, en op welke regel ze staan. De controle draait elke maandagochtend vanzelf op GitHub.

*English: finds dead and moved links in the READMEs of all your public GitHub repositories, with the line they are on. The check runs every Monday on GitHub. The page has an English button.*

![De checker met een verzonnen voorbeeld: per repository een rij streepjes en daaronder de dode links](docs/overzicht.png)

## Gebruiken

1. Download `Dead-Link-Checker.html` bij [Releases](../../releases/latest).
2. Dubbelklik op het bestand. Het opent in je browser en haalt de laatste resultaten op.
3. Klik bij een dode link op *Naar de regel op GitHub* om hem te verbeteren.

Direct opnieuw controleren kan bij *Actions → Check links → Run workflow*.

## Wat het controleert

- **Websites:** bestaat de pagina nog, of is hij voorgoed verhuisd?
- **Bestanden en afbeeldingen** in je eigen repositories, ook op hoofdletters
- **Koppen:** bestaat de kop achter het `#` nog?
- **DOI's:** kent doi.org het nummer?

Elke link krijgt een uitkomst:

| Uitkomst | Betekenis |
| --- | --- |
| Dood | De pagina, website, het bestand of de kop bestaat niet |
| Verhuisd | De website stuurt voorgoed door naar een ander adres |
| Onzeker | De website weigert automatische controles, had een storing of stuurt door naar de voorpagina. Open de link zelf |

## Op je eigen computer

Met [Node.js](https://nodejs.org/) 22 of nieuwer controleer je ook privérepositories en README's die nog niet op GitHub staan:

```
node check.js ../mijn-project ../nog-een-project
node check.js ../mijn-project --out resultaat.json   # open dit bestand op de pagina
node check.js --owner jouw-account                   # alle openbare repositories van een account
```

Met `--no-web` kijkt hij alleen naar bestanden en koppen.

## Waar je op moet letten

- Een pagina die nog bestaat maar nu iets anders toont, valt niet op.
- Een kop op een website van iemand anders wordt niet nagekeken.
- Bij een DOI wordt niet bekeken of de uitgever de pagina nog heeft. Uitgevers weigeren vaak automatische controles.
- Forks, privérepositories en README's in mappen als `node_modules` doen op GitHub niet mee.
- Het vinden van links en koppen is op 157 Markdown-bestanden vergeleken met [marked](https://github.com/markedjs/marked) en [github-slugger](https://github.com/Flet/github-slugger), zonder verschil.
- De pagina is getest in Chromium, op computer- en telefoonformaat. Niet getest in Firefox en Safari.

## Internet en updates

De pagina haalt de resultaten op bij raw.githubusercontent.com en kijkt daar hoogstens één keer per dag of er een nieuwe versie is; dat laatste kan uit bij *Uitleg*. Met *Bijwerken* vervangt het programma zichzelf in Chrome en Edge. In andere browsers download je zo het nieuwe bestand. De controle zelf bezoekt de websites vanaf een server van GitHub.

## Voor ontwikkelaars

JavaScript, omdat dezelfde taal op GitHub Actions en in de browser werkt. Een browser mag andere websites niet zelf controleren, dus dat doet `check.js` op GitHub. Er zijn geen dependencies. `links.js` leest de Markdown en `app.js` is de pagina. De bestanden die met `kit` beginnen komen uit [tool-starter](https://github.com/svgbml/tool-starter).

```
node --test       # tests
node build.js     # maakt dist/Dead-Link-Checker.html
node look.js      # maakt schermafbeeldingen (heeft Playwright nodig)
```

Voor je eigen account: maak een kopie van deze repository, pas `svgbml` aan in `tool.js`, `kit.js`, `build.js` en `app.js`, en start *Check links*.

Nieuwe versie uitbrengen: verhoog `version` in `tool.js`, schrijf in `notes.md` wat er nieuw is en start bij *Actions* de workflow *Release*.
