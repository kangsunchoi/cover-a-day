/*
 * Cover a Day: sample world.
 *
 * EVERYTHING IN THIS FILE IS INVENTED. The animals, rescuers, sponsor, pack
 * members and amounts are made up so the site has something to show. None of
 * it comes from PetFinder.my or from the competition data.
 *
 * Field codes follow the public data dictionary of the PetFinder.my Adoption
 * Prediction dataset (Type 1 = dog, 2 = cat; Vaccinated 1 = yes, 2 = no,
 * 3 = not sure; and so on) so that a sample animal is described the same way
 * a real listing would be.
 */
(function (root) {
  "use strict";

  var COAT = {
    black: "#2A2C45", brown: "#8C5A3A", golden: "#D8A23F", cream: "#EFD9AE",
    gray: "#8B91A8", white: "#FBF8F0", orange: "#E08B3A"
  };

  var rescuers = [
    { id: "r1", name: "Aunty Lim's porch", kind: "One rescuer, at home", place: "Petaling Jaya, Selangor",
      since: 2014, dailyCostSen: { "1": 600, "2": 400 },
      blurb: "Feeds the strays on her street and keeps the ones that need a vet on her back porch until they find homes." },
    { id: "r2", name: "Kampung Tails", kind: "Volunteer group", place: "Ipoh, Perak",
      since: 2019, dailyCostSen: { "1": 650, "2": 450 },
      blurb: "Six volunteers who foster dogs from the villages around Ipoh in their own homes." },
    { id: "r3", name: "Second Bowl Shelter", kind: "Shelter", place: "Kuala Lumpur",
      since: 2011, dailyCostSen: { "1": 700, "2": 500 },
      blurb: "A forty-kennel shelter that runs on donations. Most animals arrive after an owner moves away or dies." },
    { id: "r4", name: "Lorong Cats", kind: "One rescuer, at home", place: "George Town, Pulau Pinang",
      since: 2017, dailyCostSen: { "1": 600, "2": 400 },
      blurb: "Traps, neuters and rehomes cats from the back lanes of George Town." }
  ];

  // State codes: 41326 Selangor, 41401 Kuala Lumpur, 41327 Pulau Pinang, 41330 Perak.
  var pets = [
    { id: "kopi", name: "Kopi", rescuerId: "r3", daysInCare: 41, pastCoveredShare: 0.25, coveredAhead: 0,
      breedText: "Mixed breed", place: "Kuala Lumpur",
      input: { Type: 1, Age: 84, Gender: 1, MaturitySize: 3, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 2, VideoAmt: 0, HasName: 1, Breed1: 307, HasBreed2: 0,
               Color1: 1, ColorCount: 1, State: 41401 },
      look: { species: "dog", base: COAT.black, patch: null, ears: "down", pattern: "plain" },
      story: "Kopi guarded a closed-down workshop for years after its owner moved away. He is seven, calm, and knows sit and wait. Old black dogs wait longest with us, and he has watched three kennel neighbours leave already. He needs someone who is home most of the day." },
    { id: "milo", name: "Milo", rescuerId: "r3", daysInCare: 12, pastCoveredShare: 0.6, coveredAhead: 3,
      breedText: "Mixed breed", place: "Kuala Lumpur",
      input: { Type: 1, Age: 30, Gender: 1, MaturitySize: 2, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 5, VideoAmt: 0, HasName: 1, Breed1: 307, HasBreed2: 0,
               Color1: 2, ColorCount: 2, State: 41401 },
      look: { species: "dog", base: COAT.brown, patch: COAT.cream, ears: "down", pattern: "muzzle" },
      story: "Milo was left tied to our gate with a bag of rice beside him. He is house-trained, walks well on a lead and leans his whole weight on anyone who scratches his ears. He gets along with other dogs but would chase a cat. A family with a yard would suit him." },
    { id: "teh", name: "Teh", rescuerId: "r1", daysInCare: 3, pastCoveredShare: 0.7, coveredAhead: 2,
      breedText: "Domestic short hair", place: "Petaling Jaya, Selangor",
      input: { Type: 2, Age: 4, Gender: 2, MaturitySize: 1, FurLength: 1, Vaccinated: 2, Dewormed: 1, Sterilized: 2,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 4, VideoAmt: 0, HasName: 1, Breed1: 266, HasBreed2: 0,
               Color1: 3, ColorCount: 2, State: 41326 },
      look: { species: "cat", base: COAT.orange, patch: COAT.white, ears: "up", pattern: "tabby" },
      story: "Teh was found in a drain during the monsoon rains, loud enough to be heard from the road. She is four months old, eats everything and sleeps on shoulders. Her first vaccination is booked for next week." },
    { id: "nasilemak", name: "Nasi and Lemak", rescuerId: "r1", daysInCare: 1, pastCoveredShare: 0, coveredAhead: 0,
      breedText: "Domestic short hair", place: "Petaling Jaya, Selangor",
      input: { Type: 2, Age: 2, Gender: 3, MaturitySize: 1, FurLength: 1, Vaccinated: 2, Dewormed: 2, Sterilized: 2,
               Health: 1, Quantity: 2, Fee: 0, PhotoAmt: 3, VideoAmt: 0, HasName: 1, Breed1: 266, HasBreed2: 0,
               Color1: 1, ColorCount: 2, State: 41326 },
      look: { species: "cat", base: COAT.black, patch: COAT.white, ears: "up", pattern: "muzzle" },
      story: "Brother and sister, found together in a cardboard box behind a food court. They are two months old and do everything as a pair, including falling asleep in the food bowl. We would like them to go to the same home." },
    { id: "bulan", name: "Bulan", rescuerId: "r4", daysInCare: 27, pastCoveredShare: 0.35, coveredAhead: 1,
      breedText: "Domestic medium hair", place: "George Town, Pulau Pinang",
      input: { Type: 2, Age: 60, Gender: 2, MaturitySize: 2, FurLength: 2, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 2, Quantity: 1, Fee: 0, PhotoAmt: 3, VideoAmt: 0, HasName: 1, Breed1: 265, HasBreed2: 0,
               Color1: 6, ColorCount: 1, State: 41327 },
      look: { species: "cat", base: COAT.gray, patch: null, ears: "up", pattern: "plain" },
      story: "Bulan came in with a fractured back leg after a road accident. The cast is off and she walks with a small limp that the vet says will stay. She is five, spayed, quiet, and prefers a lap to a toy." },
    { id: "roti", name: "Roti", rescuerId: "r2", daysInCare: 5, pastCoveredShare: 0.6, coveredAhead: 4,
      breedText: "Terrier mix", place: "Ipoh, Perak",
      input: { Type: 1, Age: 3, Gender: 1, MaturitySize: 2, FurLength: 2, Vaccinated: 2, Dewormed: 1, Sterilized: 2,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 6, VideoAmt: 1, HasName: 1, Breed1: 218, HasBreed2: 1,
               Color1: 7, ColorCount: 2, State: 41330 },
      look: { species: "dog", base: COAT.white, patch: COAT.brown, ears: "up", pattern: "patch" },
      story: "Roti is three months old and was the only one of his litter we could catch before the heavy rain. He is learning to use newspaper, sleeps through the night and believes every shoe is his." },
    { id: "sayang", name: "Sayang", rescuerId: "r2", daysInCare: 66, pastCoveredShare: 0.2, coveredAhead: 0,
      breedText: "Mixed breed", place: "Ipoh, Perak",
      input: { Type: 1, Age: 120, Gender: 2, MaturitySize: 2, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 3, Quantity: 1, Fee: 0, PhotoAmt: 2, VideoAmt: 0, HasName: 1, Breed1: 307, HasBreed2: 0,
               Color1: 3, ColorCount: 1, State: 41330 },
      look: { species: "dog", base: COAT.golden, patch: COAT.white, ears: "down", pattern: "muzzle" },
      story: "Sayang is ten years old and lost a front leg long before we met her. She manages stairs slowly and naps most of the afternoon. Senior dogs with three legs rarely get asked about, so she has been with us the longest. She is gentle with children." },
    { id: "cili", name: "Cili", rescuerId: "r4", daysInCare: 9, pastCoveredShare: 0.5, coveredAhead: 2,
      breedText: "Tabby", place: "George Town, Pulau Pinang",
      input: { Type: 2, Age: 10, Gender: 2, MaturitySize: 1, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 5, VideoAmt: 0, HasName: 1, Breed1: 299, HasBreed2: 0,
               Color1: 2, ColorCount: 2, State: 41327 },
      look: { species: "cat", base: COAT.brown, patch: COAT.cream, ears: "up", pattern: "tabby" },
      story: "Cili lives up to her name: small and fiery. She is ten months old, was spayed last month, and will fetch a bottle cap for as long as you keep throwing it." },
    { id: "bujang", name: "Bujang", rescuerId: "r1", daysInCare: 58, pastCoveredShare: 0.3, coveredAhead: 0,
      breedText: "Domestic short hair", place: "Petaling Jaya, Selangor",
      input: { Type: 2, Age: 36, Gender: 1, MaturitySize: 2, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 1, VideoAmt: 0, HasName: 1, Breed1: 266, HasBreed2: 0,
               Color1: 1, ColorCount: 1, State: 41326 },
      look: { species: "cat", base: COAT.black, patch: null, ears: "up", pattern: "plain" },
      story: "Bujang turned up at the back door every evening for a year before he let anyone touch him. Now he head-butts for attention. He is three, neutered, and black cats are always the last to be chosen here." },
    { id: "putih", name: "Putih", rescuerId: "r3", daysInCare: 8, pastCoveredShare: 0.75, coveredAhead: 5,
      breedText: "Shih Tzu", place: "Kuala Lumpur",
      input: { Type: 1, Age: 48, Gender: 2, MaturitySize: 1, FurLength: 3, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 150, PhotoAmt: 7, VideoAmt: 0, HasName: 1, Breed1: 205, HasBreed2: 0,
               Color1: 7, ColorCount: 1, State: 41401 },
      look: { species: "dog", base: COAT.white, patch: COAT.cream, ears: "down", pattern: "plain" },
      story: "Putih's owner moved overseas and could not take her along. She is four, fully vaccinated and groomed, and used to apartment life. The adoption fee covers her vaccinations and spaying." },
    { id: "lima", name: "The five", rescuerId: "r2", daysInCare: 2, pastCoveredShare: 0.5, coveredAhead: 1,
      breedText: "Mixed breed puppies", place: "Ipoh, Perak",
      input: { Type: 1, Age: 2, Gender: 3, MaturitySize: 2, FurLength: 1, Vaccinated: 2, Dewormed: 1, Sterilized: 2,
               Health: 1, Quantity: 5, Fee: 0, PhotoAmt: 4, VideoAmt: 0, HasName: 0, Breed1: 307, HasBreed2: 0,
               Color1: 2, ColorCount: 3, State: 41330 },
      look: { species: "dog", base: COAT.brown, patch: COAT.black, ears: "down", pattern: "patch" },
      story: "Five puppies from one litter, about two months old, born under a hawker stall. They have no names yet and can be adopted one by one. Until then they get through five bowls a day between them." },
    { id: "datuk", name: "Datuk", rescuerId: "r3", daysInCare: 96, pastCoveredShare: 0.3, coveredAhead: 1,
      breedText: "Persian", place: "Kuala Lumpur",
      input: { Type: 2, Age: 96, Gender: 1, MaturitySize: 2, FurLength: 3, Vaccinated: 1, Dewormed: 1, Sterilized: 1,
               Health: 1, Quantity: 1, Fee: 80, PhotoAmt: 3, VideoAmt: 0, HasName: 1, Breed1: 285, HasBreed2: 0,
               Color1: 5, ColorCount: 1, State: 41401 },
      look: { species: "cat", base: COAT.cream, patch: null, ears: "up", pattern: "plain" },
      story: "Datuk is an eight-year-old Persian whose owner died last year. He needs brushing every day and takes a while to trust new people. He has been with us for more than three months." },
    { id: "awan", name: "Awan", rescuerId: "r4", daysInCare: 15, pastCoveredShare: 0.55, coveredAhead: 3,
      breedText: "Domestic long hair", place: "George Town, Pulau Pinang",
      input: { Type: 2, Age: 6, Gender: 2, MaturitySize: 2, FurLength: 3, Vaccinated: 1, Dewormed: 1, Sterilized: 2,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 8, VideoAmt: 0, HasName: 1, Breed1: 264, HasBreed2: 0,
               Color1: 7, ColorCount: 1, State: 41327 },
      look: { species: "cat", base: COAT.white, patch: COAT.gray, ears: "up", pattern: "patch" },
      story: "Awan is six months old with long white fur. She was handed in by a student who could not keep pets in the hostel. She is shy for the first hour and then follows you from room to room." },
    { id: "momo", name: "Momo", rescuerId: "r2", daysInCare: 20, pastCoveredShare: 0.45, coveredAhead: 2,
      breedText: "Labrador mix", place: "Ipoh, Perak",
      input: { Type: 1, Age: 14, Gender: 1, MaturitySize: 3, FurLength: 1, Vaccinated: 1, Dewormed: 1, Sterilized: 2,
               Health: 1, Quantity: 1, Fee: 0, PhotoAmt: 4, VideoAmt: 0, HasName: 1, Breed1: 141, HasBreed2: 1,
               Color1: 3, ColorCount: 1, State: 41330 },
      look: { species: "dog", base: COAT.golden, patch: null, ears: "down", pattern: "plain" },
      story: "Momo is a fourteen-month-old Labrador mix with more energy than our yard can hold. He knows sit, forgets it when he is excited, and loves water. He needs space to run and someone patient." }
  ];

  function wordCount(text) {
    var t = String(text || "").trim();
    return t ? t.split(/\s+/).length : 0;
  }
  for (var i = 0; i < pets.length; i++) pets[i].input.DescWords = wordCount(pets[i].story);

  var SAMPLE = {
    seed: 20270228,
    notice: "Every animal, rescuer, sponsor and payment on this site is an invented sample.",
    feeModel: { pct: 0.03, fixedSen: 100, label: "3% + RM 1.00 per card payment" },
    guardianSen: 2000,        // care bought by the monthly plan
    guardianFeeSen: 500,     // its membership fee, which pays for the service
    sponsorFeeShare: 0.10,   // service fee a sponsor pays on top of its bowls
    coat: COAT,
    rescuers: rescuers,
    pets: pets,
    sponsor: { name: "Bowlful Co.", bowlSen: 500, bowlsPerDay: 12, givenSen: 0 },
    pack: { name: "Level 9 office pack", members: ["Hui Min", "Farid", "Priya", "Daniel"], days: 46, homes: 3 }
  };

  if (typeof module === "object" && module.exports) module.exports = SAMPLE;
  else root.UH_SAMPLE = SAMPLE;
})(typeof self !== "undefined" ? self : this);
