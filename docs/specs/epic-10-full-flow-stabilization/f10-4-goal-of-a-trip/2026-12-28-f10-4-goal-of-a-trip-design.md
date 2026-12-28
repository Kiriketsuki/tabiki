# The goal of a trip: a list of places inside Tabiki

**Status:** proposal of 28 December 2026 for points 1 and 2 of #518. No code yet.

**The problem:** a person names a trip "Kyoto in winter", and Tabiki does not know Kyoto. The map starts at Singapore for everybody, and the search looks only in the part of the map in view.

**The proposal:** "New trip" asks "Where do you go?". The answer comes from a list of 20,000 places inside the app, made from Wikidata. It needs no server and also works without a signal. Without an answer, the new trip shows the world.

## Which source

I tested 60 usual goals. Small ones are among them, such as Hakone, Sintra, Hallstatt and Chefchaouen.

| Source                      | Goals found | Packed size | Credit line |
| --------------------------- | ----------- | ----------- | ----------- |
| Natural Earth, 7,342 places | 42          | not tested  | No          |
| GeoNames, best 20,000       | 54          | 182 KB      | Yes         |
| **Wikidata, best 20,000**   | **59**      | **198 KB**  | **No**      |
| Wikidata, best 22,000       | 60          | 218 KB      | No          |

- **Which places:** each place with a page in the English travel guide Wikivoyage. We use only the fact that the page exists, and no text of it. The places with the most Wikipedia pages come first.
- **More than towns:** the list also knows Bali, Tuscany, Yosemite, the Amalfi Coast and the Scottish Highlands.
- **The missing one** is Jiufen in Taiwan. The script keeps a short list of places that always go in.
- **Size:** packed with Brotli, with the English name, the local name, the country and the position. Tabiki itself needs about 2.1 MB today.
- **Licence:** Wikidata releases its data under [CC0](https://www.wikidata.org/wiki/Wikidata:Licensing), so into the public domain. I read that page on 28 December 2026.

## Names in the language of the person

"Lissabon", "Lisbona" and "リスボン" find Lisbon only with more names. All languages in one file would be too much. So each language gets a small file, and a phone loads only its own one.

| Language                                              | List and language together |
| ----------------------------------------------------- | -------------------------- |
| German, French, Spanish, Italian, Dutch, Polish, more | 212 to 221 KB              |
| Korean                                                | 268 KB                     |
| Russian                                               | 280 KB                     |
| Japanese                                              | 283 KB                     |
| Chinese                                               | 295 KB                     |

- **All stay below the limit of 300 KB.**
- **Without these files,** 12 of 20 German city names find nothing, for example "Mailand" and "Kopenhagen". With them, all 20 work.
- **Local names:** 54 of 60 work at the start of a word. Thai and Khmer names have words such as "town of" in front, so the search must also look inside a name there.

## Names that exist more than once

- The best known place comes first, and each line shows the country: "Porto, Portugal" stands before "Porto, France".
- 668 names exist more than once in one country, for example Springfield in the USA. The script adds the region to these 1,791 places, so that a person sees "Springfield, Illinois". I have not measured that size yet.

## How it works

1. The list comes with the offline copy of the app. Tabiki reads it only when "New trip" or "Edit trip" opens.
2. A trip can hold destinations already, with a name, a country and a position. The choice fills the first one.
3. The map then opens there, and so the search for places looks in the right part.
4. A person can leave the field empty, or write a place that the list does not know. That trip shows the world.

One search takes about 1 millisecond on the PC. A phone needs a test.

## How we make the list again

- One script in the repository, `scripts/make-places.mjs`, asks the query service of Wikidata and writes the files.
- It holds the questions, asks one at a time, and waits when the server says so.
- A person runs it by hand, about once a year. Tabiki itself never asks Wikidata.

## Open for the Owner

**Do friends who only read a trip need the list?** I recommend yes for now, because it is simple and always works without a signal. The other way is to load it with the first "New trip". That saves 198 KB for friends, but the first "New trip" then needs a signal.
