# The aquarium model

Aqua is a simplified model for watching and learning. It is not a tool for deciding whether a real
tank is safe. Rates were chosen from general aquarium and aquaculture knowledge, then tuned until a
typical tank behaved plausibly. They have not been calibrated against measurements from a real tank.

The code is in `sim/`: `eco.blood` (chemistry, plants, algae, health), `swim.blood` (fish),
`crawl.blood` (shrimp and snails), `food.blood` and `field.blood` (collision). Animal and plant data
are in `src/data/`.

## Units

- Distance: 1 unit is 10 cm. Concentration: mg/L. Ecology time: hours, in steps of at most 0.05 h.
- The model counts ammonia, nitrite and nitrate as nitrogen. The interface shows whole ions, as test
  kits do: ammonia × 1.22, nitrite × 3.28, nitrate × 4.43.

## Water

| Process | How it is modelled |
| --- | --- |
| Mixing | One well-mixed body of water. There are no local differences in chemistry. |
| Oxygen | Moves towards saturation, which falls as water warms. Filter flow and an air stone speed this up; floating plants slow it. Animals, bacteria and decay use oxygen. |
| CO₂ and pH | pH = 7 + log₁₀(3 × KH / CO₂), limited to 4.5–9.2, with KH lowered slightly by tannins. Other acids and buffers are ignored. |
| Toxic ammonia | The un-ionised share follows Emerson's formula for pH and temperature. |
| Nitrogen cycle | Food and waste → detritus → ammonia → nitrite → nitrate. Two bacterial colonies grow when fed and shrink slowly when starved. They depend on oxygen, temperature and filter flow, and ammonia oxidation uses up KH. |
| Filter | Collects debris and clogs, which lowers flow. Rinsing also removes some bacteria. |
| Heat | Leaks to the room. The thermostat corrects it at a limited rate, and also cools, which most real tanks cannot do. |
| Active soil | Lowers KH towards 3 dKH and holds nutrients that rooted plants use up. |

## Plants and algae

- Growth follows the scarcest of light, CO₂, nitrogen, phosphate and iron. Potassium and other trace
  elements are not modelled.
- Light fades with depth, cloudy water and tannins. Taller neighbours and floating plants cast shade.
- Plants use oxygen all day and release it in light. A plant that cannot pay for its upkeep
  weakens, melts and returns nitrogen to the water.
- Algae is one quantity for glass and one for surfaces. It grows with light and nutrients, and is held
  back by plants and grazing animals. Individual algae species are not modelled.

## Animals

- Every animal is an individual with its own size, age, sex, temperament, hunger, stress and health.
- Stress has named causes: temperature, pH, hardness, ammonia, nitrite, nitrate, oxygen, missing
  company, crowding, harassment, hunger and illness. It builds and fades over hours.
- High stress can cause illness. Illness is one general condition, not a set of diagnosable diseases,
  and there is no medication.
- Breeding is reduced to one brood timer for the species that breed readily in home tanks.
- Behaviour combines schooling, territory, shelter, feeding, resting and obstacle avoidance. It is
  tuned to look like each species, not derived from tracking data.
- Compatibility warnings use temperature, pH, hardness, tank volume, group size, predation and
  temperament. No warning means that no listed rule was broken. It does not mean that a
  combination is guaranteed to work.

## Movement, water and light

- Drag, buoyancy, sinking food and plant sway are approximations. No fluid equations are solved.
- Collision uses a distance field on a grid, so fine twigs are rounder to a fish than they look.
- Caustics and light shafts are procedural and follow the lamp. They are not traced through the actual
  surface waves. The apparent change of depth seen through flat glass is not modelled.

## Time

- 1×–50× scales the ecosystem. Swimming stops speeding up at 3×, because faster movement looks wrong
  and makes collisions unreliable.
- Time-lapse settings raise the pace of the ecosystem further, without changing how fish swim.
- Skipping a day, a week or four weeks runs only the ecosystem. The automatic feeder is used, and
  predation is settled by chance because nobody swims.
- Time stands still while the browser tab is hidden or closed.
