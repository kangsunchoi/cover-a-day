# Cover a Day

![Cover a Day: someone pays for every day of the wait. Beside it, a card with one square for each of the first 100 days.](media/cover.png)

Cover the days of care a rescued animal needs until it is adopted.

**Live demo: https://kangsunchoi.github.io/cover-a-day/**

Cover a Day is a prototype for the *PetFinder.my – AI Fur Good* hackathon. A small model estimates how many more days each animal is likely to wait. Supporters pay for days of care, and days that turn out not to be needed move on to the next animal.

**Everything in this copy is sample data.** The animals, rescuers, sponsor and payments are invented. No card is asked for and nothing is charged.

## Try it

Open `index.html` in a browser. There is nothing to install and no server behind it: once its files are loaded, the page makes no network requests.

1. Open an animal and cover a few days (the checkout is a sample).
2. Press the yellow **Day** button and move time on. Care is used one day at a time.
3. On an animal's page, use **Demo only → Send … home today** to see unused days move to the next animal.
4. **Rescuers → List an animal**: type in a listing of your own and watch the estimate change. This is the model running on fresh inputs.
5. **Numbers → Check the model in this browser**.

## What is in the folder

| File | What it is |
|---|---|
| `index.html` | the site |
| `selftest.html` | eight checks of the model and the ledger, run in the browser |
| `assets/engine.js` | the model's prediction and the care-day maths |
| `assets/model.js` | the model: a table of weights (see below) |
| `assets/store.js` | the ledger: who paid for which day, where unused days go |
| `assets/sample-data.js` | the invented animals, rescuers, sponsor and pack |
| `assets/app.js`, `assets/app.css`, `assets/art.js` | the pages, the styles and the drawn animal faces |
| `notebook_cover_a_day.ipynb` | trains and validates the model on the competition data and writes `model.js` |
| `tests/run_tests.js` | 257 checks of the maths and the ledger: `node tests/run_tests.js` (Node 18 or newer, no packages) |
| `.nojekyll` | tells GitHub Pages to serve the files as they are |

## The model

A multinomial logistic regression over binned listing fields (species, age, health, number of photos, length of the description and so on). It gives the chance of each adoption-speed class; the site turns those chances into an expected number of care-days inside the first 100. The whole model is a 12 KB file and runs in the visitor's browser, so a prediction costs nothing to serve.

`assets/model.js` was written by `notebook_cover_a_day.ipynb`, run on Kaggle with the competition's adoption data. It holds weights and validation numbers, and no listing data. To fit it again:

1. Run the notebook on Kaggle with the competition data attached.
2. Download `model.js` from the notebook's output and put it in place of `assets/model.js`.
3. Open `selftest.html`. It recomputes the predictions the notebook saved in the file and must say that all checks passed.

The Numbers page shows the validation table and charts from the notebook.

## What is simulated

- Payments, and payouts to rescuers.
- The animals, the rescuers, the sponsor and the pack.
- Other supporters, whose purchases are generated at random.
- Adoption days, which are drawn from the model's own probabilities. Time moves only when the Day button is pressed.

## Data and credit

This repository contains no PetFinder.my listing, photo or text, and the live PetFinder.my site was not scraped. The trained model file holds weights learned from the data PetFinder.my provided for the hackathon, and nothing else.

## Made with AI

The site, the notebook and the documents were produced with an AI coding assistant (Claude).

## Licence

MIT. See `LICENSE`.
