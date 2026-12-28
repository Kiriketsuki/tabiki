# The goal of a trip: a list of places inside Tabiki

**Status:** built in #533. The Owner approved the proposal on 28 December 2026. It answers points 1 and 2 of #518.

**The problem before:** a person named a trip "Kyoto in winter", and Tabiki did not know Kyoto. The map started at Singapore for everybody, and the search looked only in the part of the map in view.

**The answer:** "New trip" asks "Where to?". The answer comes from a list of 20,000 places inside the app, made from Wikidata. It needs no server and also works without a signal. Without an answer, the new trip shows the world.

## Which source

I tested 60 usual goals. Small ones are among them, such as Hakone, Sintra, Hallstatt and Chefchaouen. The sizes are those of the test. The built list has more columns and is a little larger.

| Source                      | Goals found | Packed size | Credit line |
| --------------------------- | ----------- | ----------- | ----------- |
| Natural Earth, 7,342 places | 42          | not tested  | No          |
| GeoNames, best 20,000       | 54          | 182 KB      | Yes         |
| **Wikidata, best 20,000**   | **59**      | **198 KB**  | **No**      |
| Wikidata, best 22,000       | 60          | 218 KB      | No          |

- **Which places:** each place with a page in the English travel guide Wikivoyage. We use only the fact that the page exists, and no text of it. The places with the most Wikipedia pages come first.
- **What stays out:** pages about languages, airports and old empires, because they are no goal of a trip.
- **More than towns:** the list also knows Bali, Tuscany, Yosemite, the Amalfi Coast and the Scottish Highlands.
- **The missing one** is Jiufen in Taiwan. The script keeps a short list of places that always go in.
- **Size:** packed with Brotli, with the English name, the local name, the country and the position. Tabiki itself needs about 2.1 MB today.
- **Licence:** Wikidata releases its data under [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing), so into the public domain. I read that page on 28 December 2026.

## Names in the language of the person

"Lissabon", "Lisbona" and "リスボン" find Lisbon only with more names. All languages in one file would be too much. So each language gets a small file, and a phone loads only its own one.

| Language                                              | List and language together |
| ----------------------------------------------------- | -------------------------- |
| German, French, Spanish, Italian, Dutch, Polish, more | 222 to 229 KB              |
| Korean                                                | 271 KB                     |
| Russian                                               | 285 KB                     |
| Japanese                                              | 288 KB                     |
| Chinese                                               | 299 KB                     |

- **All stay below the limit of 300 KB.** The list without a language has 202 KB and 19,941 places. When the data grows, the script leaves out the least known places by itself and says how many.
- **When it loads:** the phone gets its language file when "New trip" opens with a signal, and keeps it. Nothing waits for it.
- **Without these files,** 12 of 20 German city names find nothing, for example "Mailand" and "Kopenhagen". With them, all 20 work.
- **Local names:** 54 of 60 work at the start of a word. Thai and Khmer names have words such as "town of" in front, so the search must also look inside a name there.

## Names that exist more than once

- The best known place comes first, and each line shows the country: "Porto, Portugal" stands before "Porto, France".
- Some names exist more than once in one country, for example Springfield in the USA. The script adds the region to these 1,683 places, so that a person sees "Springfield, Illinois". For 20 of them, Wikidata has no region.
- "New York" finds the city before the state, because a person who writes it means the city.

## Places in several countries

**The rule:** a place that Wikidata puts in several countries shows its name alone.

This is a decision of the Owner and not a gap in the data. Do not add a country to such a place.

- 259 places follow this rule today. Some are large, such as the Alps and the Nile. For others, such as Jerusalem, Crimea and Kashmir, one country would take a side.
- The script writes the code `ZZ` for them, and a unit test guards the rule.

## How it works

1. The list comes with the offline copy of the app. Tabiki reads it only when "New trip" or "Edit trip" opens.
2. The choice becomes a destination with a name, a country and a position. "Add another place" is for a round trip.
3. The map then opens there, and so the search for places looks in the right part.
4. A person can leave the field empty, or write a place that the list does not know. That trip shows the world.
5. "Edit trip" offers places for an old destination without a position. Only a tap changes it.
6. The search reads "sao paulo", "Zuerich" and "kobenhavn", and it forgives one wrong letter.

One search takes about 1 millisecond on the PC. A phone needs a test.

## How we make the list again

- One script in the repository, `scripts/make-places.mjs`, asks the query service of Wikidata and writes the files.
- It holds the questions, asks one at a time, and waits when the server says so.
- Its requests name no person and no project.
- A person runs it by hand, about once a year. Tabiki itself never asks Wikidata.

## The decision about friends

Friends who only read a trip get the list too. So "New trip" works without a signal on each phone. The other way was to load the list with the first "New trip", and that needs a signal.
