# Kvizeris

Vakaro viktorina, kurią žaidžiate savo namų tinkle. Ekrane (televizoriuje ar kompiuteryje)
rodomi klausimai, laikas ir rezultatai, o telefonai naudojami kaip pulteliai atsakymams ir
melams rašyti.

Žaidimas veikia be interneto: užtenka, kad televizorius/kompiuteris ir visų žaidėjų telefonai
būtų prisijungę prie to paties Wi-Fi tinklo. Interneto prireiks tik tada, jei žaisite
klausimus su nuotraukomis – nuotraukos įkeliamos iš interneto.

## Ko reikia

- Kompiuterio su įdiegtu [Node.js](https://nodejs.org) (20 ar naujesnė versija)
- Naršyklės televizoriuje ar kompiuteryje, kuris rodys klausimus
- Vieno ar kelių telefonų, prisijungusių prie to paties Wi-Fi tinklo

## Kaip paleisti

1. Įdiek Node.js iš https://nodejs.org (spausk „LTS“).
2. Atsidaryk terminalą (Windows: „PowerShell“, Mac: „Terminal“) projekto aplanke, kuriame
   yra šis žaidimas.
3. Suvesk tris komandas po vieną:

```bash
npm install
npm run build
npm run dev
```

Po to terminale pamatysi kažką panašaus:

```
Kvizeris server listening on port 3000
Join URL: http://192.168.0.24:3000/
```

## Kaip žaisti

1. Televizoriuje ar kompiuteryje atidaryk naršyklę ir įvesk adresą
   `http://localhost:3000` (jei žaidžiame tame pačiame kompiuteryje) – ekrane pamatysi
   kambario kodą ir QR kodą.
2. Žaidėjai telefonais nuskenuoja QR kodą iš ekrano (arba telefone atsidaro parodytą nuorodą
   ir suveda kambario kodą) ir įrašo savo slapyvardį.
3. Šeimininkas ekrane pasirenka žaidimo režimą, klausimo laiką ir kategorijas, tada spaudžia
   „Pradėti žaidimą“.
4. Ekrane rodomi klausimai, o telefone spaudžiate atsakymą. Greitesnis teisingas atsakymas
   duoda daugiau taškų.
5. Po kiekvieno klausimo rodomi rezultatai, o pabaigoje – nugalėtojas ir podiumas. Tame
   pačiame kambaryje galima žaisti dar kartą.

## Ką gali žaidimas

- **Dvi žaidimo rūšys:**
  - **Klasika** – klausimai su 4 atsakymų variantais arba „Tiesa / Netiesa“.
  - **Fibbage** – visi sugalvoja įtikinamą melą, paskui balsuojama, kuris atsakymas tikras.
- **10 kategorijų** – Geografija, Istorija, Gamta, Mokslas, Kultūra, Lietuva, Sportas,
  Menas, Kinas, Pasaulis. Iš viso apie 6000 klausimų lietuvių kalba.
- **Klausimai su nuotraukomis** – ekrane parodoma nuotrauka, o laikas pradeda eiti tik tada,
  kai ji pasirodo.
- **Iki 15 žaidėjų** viename kambaryje.
- **Garsai ir animacija** – šventiniai efektai, muzika ir signalai (nereikia jokių garso
  failų), garsą galima išjungti.
- **Veikia be interneto** – nereikia jokios paskyros ar registracijos.

## Nuotraukų klausimai

Nuotraukos saugomos ne žaidime: jos įkeliamos iš interneto, kai parodomas klausimas. Todėl
norint žaisti su nuotraukomis, ekraną rodantis kompiuteris tuo metu turi būti prisijungęs prie
interneto. Jei nuotrauka neįkeliama, ekrane parašoma „Nuotrauka neįkelta“, o žaidimas vis
tiek tęsiasi. Telefonuose nuotrauka niekada nerodoma – ją mato tik ekranas.

## Jei kas nors nepavyksta

- **Telefonas neužsijungia / nerodo nuorodos** – patikrinkite, ar telefonas ir kompiuteris
  prisijungę prie to paties Wi-Fi tinklo.
- **Telefonas neranda serverio** – Windows kompiuteryje leiskite Node.js per užkardą
  (firewall), kai sistema to paprašo pirmą kartą paleidus žaidimą.
- **Užimtas 3000 portas** – paleiskite nurodę kitą portą, pvz. Windows PowerShell:
  `$env:PORT=3001; npm run dev` (Mac/Linux: `PORT=3001 npm run dev`) ir naudokite atitinkamą
  adresą.
- **Pametėte slapyvardį** – tiesiog įrašykite jį iš naujo tame pačiame telefone; prisijungimas
  išsaugomas naršyklėje.

## Kas žaidimo viduje (techninė informacija)

Visa techninė informacija kūrėjams – kaip paleisti testus, kaip kuriami klausimai, kaip
veikia serveris ir formatas – yra faile [docs/development.md](docs/development.md).
Projekto planai ir sprendimai – aplanke [docs/](docs/).
