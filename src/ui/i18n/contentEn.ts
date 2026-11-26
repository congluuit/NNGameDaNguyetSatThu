/*
 * Bản dịch tiếng Anh cho phần truyện trong src/data: tên quái và codex, mảnh ký ức, tranh truyện,
 * nhân vật phụ, thoại ở trại, rương, chapter 2 và 3. Khóa "data.<loại>.<id>.<trường>" (xem i18n.ts, tData).
 * Dịch thoáng theo ý, giữ giọng lạnh và gọn của bản tiếng Việt.
 */
import { registerStrings } from "../i18n";

type Rows = Record<string, Record<string, string>>;

const CODEX_ENEMY: Rows = {
  swarm: {
    name: "Bone Soldier",
    desc: "Old soldiers' bones, stitched back into human shape by black roots. They do not remember whom they served, only how to surround.",
    tip: "They form a ring and take turns lunging in. Stand in the middle and sweep, and the whole pack breaks apart.",
  },
  shooter: {
    name: "Bone Mage",
    desc: "A skeleton with a fungal flame lodged in one eye socket. It likes to stand back and watch others die first.",
    tip: "It charges up, then fires along a straight warning line. Sidestep the line and dash in, it is weak up close.",
  },
  charger: {
    name: "Bone Blademan",
    desc: "A swordsman who died on his feet, roots grown through his armor for sinew. When he lowers his head, the forest holds its breath.",
    tip: "A long warning line means he is about to charge. Dodge sideways and circle behind him, his recovery is slow.",
  },
  spore: {
    name: "Blast Cap",
    desc: "A mushroom grown on a corpse that, once fed, tears up its roots to look for the next one. Inside waits a cloud of poison spores.",
    tip: "It runs straight at you, then swells. When it swells, dash far away, or kill it before it gets close.",
  },
  elite: {
    name: "Bone General",
    desc: "The general of a nameless army, still in full command armor. Black roots hold him upright like a pillar.",
    tip: "Thick armor, slow to turn. Get behind him and cut, break the armor and he stands stunned for a while.",
  },
  boss: {
    name: "Root Fiend",
    desc: "The keeper of the gate to the second layer, an ancient trunk wrapped around a suit of old armor. Its roots remember every drop of blood spilled in the forest.",
    tip: "Its roots stab out in a long straight line, so do not linger in front of it. When it is badly hurt, it fires rings of thorns and charges.",
  },
  crawler: {
    name: "Crystal Spider",
    desc: "A small spider with a back of crystal as sharp as broken glass. One is harmless. A swarm is a hailstorm.",
    tip: "They come fast and many, but die easily. Hold your ground and sweep, running only drags the swarm behind you.",
  },
  shardling: {
    name: "Shattered Wisp",
    desc: "A scrap of soul trapped in crystal that broke and reassembled itself wrong. It throws its own broken pieces.",
    tip: "Three shards fan out like a hand of cards. Step sideways out of its line of sight instead of backing straight away, then close in.",
  },
  leaper: {
    name: "Pouncer",
    desc: "A blind hunter of the rock crevices that finds its prey by the sound of footsteps. It pounces first and sniffs later.",
    tip: "It leaps onto the exact spot you are standing. When it crouches, dash away, then strike as it lands.",
  },
  golem: {
    name: "Stone Husk",
    desc: "Cave rock that stood up around a crystal heart. Slow, heavy, and it has never known pain.",
    tip: "Do not trade blows with it. Break its stone armor, then unload while it is stunned.",
  },
  geomancer: {
    name: "Vein Reader",
    desc: "He once read the veins of the rock for the guild. Now the rock reads him back, and makes the ground sprout spikes under strangers' feet.",
    tip: "Crystal spikes rise right where you stand. Keep moving, and take him down before the rest.",
  },
  elite2: {
    name: "Crystal Warden",
    desc: "A crystal knight guarding the narrowest halls. Its armor shines so bright that enemies see their own reflection before they see the blade.",
    tip: "When it leaps, dash out of the warning ring. The moment it lands is the moment to stab its back.",
  },
  boss2: {
    name: "The Nameless Shade",
    desc: "A former assassin of the Moonshade Guild, his name and face eaten by the sigil. He still taps his knives twice before every cut.",
    tip: "The two taps are a warning. Dive in at an angle when he throws his fan of knives, and never stand still when the shadow blades fall.",
  },
  drowned: {
    name: "Drowned One",
    desc: "Guards who drowned long ago, still in sodden uniform. They march in file as if they remember the change of watch.",
    tip: "They push in as a pack. Clear them from the edges inward, and do not let them close the circle.",
  },
  harpooner: {
    name: "Harpooner",
    desc: "A spear thrower on the city walls, eyes rotted but aim still true. A harpoon tearing through water sounds like a whistle.",
    tip: "Harpoons fly fast and far, but it needs a beat to aim. When the warning line appears, step sideways, never run along it.",
  },
  shieldGuard: {
    name: "Shield Warden",
    desc: "A warden with a bronze shield engraved with a full moon, a crest the guild abandoned long ago. It has never turned its back on an enemy.",
    tip: "The shield blocks every blow from the front. Dash through it and strike its back.",
  },
  bloater: {
    name: "Bloated Corpse",
    desc: "A body soaked so long it swelled with foul gas. It walks slowly, yet no one wants to be near it when it stops.",
    tip: "Land a few hits, then back off at once. When it swells, dash far away, the blast is wider than you think.",
  },
  tidecaller: {
    name: "Tidecaller",
    desc: "A priest of the sunken citadel, still chanting tide prayers for a harbor with no ships left. The water listens to him more than to the moon.",
    tip: "The wave runs straight at you. Step out of its path, then close in on him.",
  },
  elite3: {
    name: "Gate Captain",
    desc: "The captain of the gate, shield in one hand and spear in the other, still shouting orders to a drowned company. Rumor says he owes someone three candles.",
    tip: "The spear thrusts straight and far. Slip to the side and circle behind him, never hit the face of the shield.",
  },
  boss3: {
    name: "The City Warden",
    desc: "A giant knight in heavy armor with a long halberd, guarding the highest tower of the sunken citadel. He swore to wait for reinforcements that never came.",
    tip: "When the bell rings, a big attack is coming, so move at once. When he charges, never stand in line with the halberd.",
  },
};

const MEMORY: Rows = {
  "m1-e1": {
    title: "Seven Shadows",
    text0: "The rope down into the Abyss was so long that A Suong gave up counting at three hundred. Seven people, seven shadows clinging to the wet rock.",
    text1: "Luc Tram came last, grinning as if on his way to a festival. Mac Tu grumbled about the rope burning his hands. Da Liem went first, and no one saw his face.",
    text2: "At the bottom, A Suong looked up at the mouth of the Abyss. The moon was still full. She said it looked like an eye staring down.",
  },
  "m1-e2": {
    title: "The Night of the Sigil",
    text0: "He remembers a cold stone room, the smell of ink mixed with blood. A silver needle moving across his back, slow as someone writing a letter.",
    text1: "The one who carved the sigil never said a word. Those hands were cold as well water, and they did not tremble once.",
    text2: "When the sigil was done, someone outside the door whispered: Blood Moon. The room went silent, as if a name had been spoken that was never meant to be.",
  },
  "m1-b1": {
    title: "Roots Remember Blood",
    text0: "The root forest greeted the squad with silence. No birds, no insects, only glowing mushrooms along the path, as if someone had lit lamps in advance.",
    text1: "Luc Tram walked past and leaned in close: captain, your eyes are red. He said it was the mushroom light.",
    text2: "He did not sleep that night. His back grew warmer and warmer, as if something under his skin were counting the breaths of the six people around the fire.",
  },
  "m1-e3": {
    title: "A Suong",
    text0: "A Suong was seventeen, the youngest of the squad. She carried a short blade Old Khau had sharpened for her, and wiped it three times a day, until the steel could show her face.",
    text1: "Once she asked: captain, does the sigil hurt? He said no, then turned away before she could see his eyes.",
    text2: "It is the first lie he can remember telling. He is not sure it was the last.",
  },
  "m1-b2": {
    title: "The Bitten Moon",
    text0: "The eclipse came sooner than the guild had said. Through the mouth of the Abyss, a black shadow bit into the full moon, the edge of the wound red as raw meat.",
    text1: "His back caught fire. He screamed at the squad to run.",
    text2: "No one ran. They drew their weapons and turned their backs to him, searching the dark for the monster. They trusted their captain was seeing something they had not yet seen.",
  },
  "m1-e4": {
    title: "Counting Down",
    text0: "A broken fragment, smoke and blood in the air. Someone calling his name, very far away, as if from the bottom of a well.",
    text1: "He counts. Six. He wants to let go of the sickles, but his hands will not listen. Five. The taste of iron. Four. Someone is crying.",
    text2: "The memory ends there, clean as a cut. The rest, he does not yet dare to pick up.",
  },
  "m1-b3": {
    title: "The Twin Cut",
    text0: "This time he remembers all of it. Luc Tram fell first, never had time to turn. Mac Tu raised his shield, then realized whom he was blocking.",
    text1: "A Suong was the last. She did not run, did not draw her blade. She only called out: captain.",
    text2: "On all six bodies, the same twin cut, curved like two new moons. No beast in the Abyss cuts like that. Only the pair of sickles in his hands.",
  },
  "m2-e1": {
    title: "Faces in the Stone",
    text0: "In the crystal cave, every face of stone is a mirror. Da Liem sees himself at twelve, skinny, hugging a pair of wooden sickles.",
    text1: "Behind the child stands a tall man, hair tied with black cloth. A crack in the crystal splits his face in two.",
    text2: "He reaches out and touches it. The stone is cold, and the crack grows a little longer.",
  },
  "m2-e2": {
    title: "Two Taps",
    text0: "His teacher taught him to tap the back of the blade twice before a cut. Once for the one about to die, once for yourself.",
    text1: "He asked why tap for yourself. His teacher said it was to remember that one day, someone would tap for you.",
    text2: "He was fourteen. He laughed and thought his teacher was being dramatic. His teacher did not laugh, only tapped him twice on the forehead.",
  },
  "m2-b1": {
    title: "The Death Notice",
    text0: "Ten years ago, the guild hung a death notice in the great hall. Tham Khuyet, fallen in the Abyss, body not recovered.",
    text1: "Da Liem stood reading it for a long time. Then he went back to his room, tapped his sickle twice, and did not know whom he was waiting for.",
    text2: "Three days later, the Guildmaster summoned him. It was time, he said, for him to receive a sigil worthy of his skill.",
  },
  "m2-e3": {
    title: "Voices in the Hall",
    text0: "The night before the carving, he heard an argument behind the Guildmaster's door. A voice he knew, the voice of a man who should have been dead.",
    text1: "He is not ready. That thing is not a sigil, it is a mouth.",
    text2: "The door slammed. By morning no one spoke of that voice. He told himself he had misheard.",
  },
  "m2-b2": {
    title: "The Nameless",
    text0: "It stood in the crystal forest, two knives hanging loose. Its face had been eaten by the sigil until no features remained.",
    text1: "Before the first cut, it tapped the back of its knife twice.",
    text2: "Da Liem froze. His hands raised the sickles on their own and tapped twice in answer, like a student reciting a lesson. The nameless one faltered for a heartbeat, then lunged.",
  },
  "m2-e4": {
    title: "Six Names",
    text0: "In the memory, a list hangs in the hall, ink still wet. Six names assigned to Captain Da Liem.",
    text1: "Luc Tram had no parents. Mac Tu was bought out of a slave market. A Suong grew up in the guild's camp. The other three were the same.",
    text2: "None of the six had family to ask where they had gone. Back then he thought it was chance.",
  },
  "m2-b3": {
    title: "The Order",
    text0: "Tham Khuyet falls. In the moment the sigil lets go of him, his eyes clear, and he says: Liem.",
    text1: "Inside his rotted armor is an order he stole from the Guildmaster's room, signed ten years ago. When the moon turns red, send the Blood Moon down with six who have no kin. The sigil must feed. Only one returns.",
    text2: "His teacher grips his wrist: I came down first to stop you. I could not.",
  },
  "m3-e1": {
    title: "The Night Bell",
    text0: "This memory is not his. In it, torches still burn on the walls, and the Sunken Citadel is not yet underwater.",
    text1: "The bell strikes the third watch. A young soldier pulls the rope, counts the tolls, then looks down the stone road to the gate.",
    text2: "He is waiting for reinforcements from above. He waits until the black water rises to the foot of the walls, then over his head.",
  },
  "m3-e2": {
    title: "The Bronze Badge",
    text0: "Da Liem pulls a bronze badge from the mud. The moon on it is still whole, not yet bitten like the guild's crest today.",
    text1: "The memory in the bronze rises like cold breath: a hall full of people, every one of them bearing a sigil, all of them still remembering their own names.",
    text2: "This was the first fortress of the Moonshade Guild. No record of the guild ever mentions it.",
  },
  "m3-b1": {
    title: "The Gatekeeper",
    text0: "In the city's muster roll, one smudged line: a sigil bearer, keeper of the forest gate on the first layer, not yet returned.",
    text1: "In the margin, someone has drawn a small branch, clumsy as a child's hand.",
    text2: "Da Liem thinks of the Root Fiend, of the roots coiled around a suit of old armor he took for some prey's remains. He never looked closely at the sigil on that armor.",
  },
  "m3-e3": {
    title: "The Deserter",
    text0: "A soldier deserts. He climbs the wall at midnight, his back still bleeding from a freshly carved sigil, murmuring a woman's name.",
    text1: "Halfway up the wall of the Abyss he forgets the name, then forgets why he is climbing at all. He stops, looks up, then looks down.",
    text2: "Then he returns to the city, takes his place in the ranks, and never leaves again.",
  },
  "m3-b2": {
    title: "The Oath",
    text0: "Back then the City Warden still had a name, and a wife waiting at the city gate. He knelt before a woman in a silver cloak and let her carve the sigil into his back.",
    text1: "He swore to hold the city until the guild returned. She said: someone will come.",
    text2: "The carving hands were cold as well water, and did not tremble once. Her face, the sigil has eaten. Only those hands remain.",
  },
  "m3-e4": {
    title: "Three Sigils",
    text0: "Da Liem lays out what he has gathered: a strip of bark from the Root Fiend, a rotted plate from his teacher's armor, the bronze badge of the sunken citadel.",
    text1: "All three bear the same moon sigil. Only the wear is different.",
    text2: "He reaches back and touches his own spine. He has seen that same sigil in the mirror every morning for ten years.",
  },
  "m3-b3": {
    title: "The Last Task",
    text0: "The City Warden falls, and his memories pour out like a river breaking its banks. He was the first sigil bearer ever sent into the Abyss.",
    text1: "The sigil ate his name, the faces of his wife and child, even the reason he held a halberd. The last thing it left him was his oath to guard the city.",
    text2: "The Root Fiend, Tham Khuyet, the City Warden. Everyone who carries a sigil into the Abyss becomes the keeper of a layer. Below the tower, the stairs to the fourth layer wait for the next one.",
  },
};

const STORY: Rows = {
  prologue: {
    title: "The Bottom of the Abyss",
    page0: "A thousand years ago, the Moon Eater bit away half the moon. The broken piece fell and punched through the earth, and the Abyss was born.",
    page1: "Each time the moon turns red, the Abyss opens its mouth. The Moonshade Guild sends assassins down, a moon sigil carved into each of their backs.",
    page2: "The sigil grants the power of the shattered moon. In return, it slowly eats its bearer's memories.",
    page3: "Da Liem wakes at the bottom of the first layer. Around him lie six bodies in the guild's cloaks.",
    page4: "He does not remember why he is here. He only knows his back is burning, as if a fire were lit beneath his skin.",
  },
  ch1Intro: {
    title: "Black Root Forest",
    page0: "The rope back to the surface has snapped. The only way still open leads deeper into the forest.",
    page1: "Black roots bore through stone, human bones hang from them like ripe fruit. Glowing fungi light the way for hunter and prey alike.",
    page2: "At the end of the forest, something guards the gate to the second layer. The people of the Abyss call it the Root Fiend.",
    page3: "Da Liem tightens his grip on both sickles. With every beast that falls, the sigil on his back grows a little warmer.",
  },
  ch1Outro: {
    title: "The Twin Cut",
    page0: "The Root Fiend crashes down. The last shard of memory falls into Da Liem's hand, clear as still water.",
    page1: "A red eclipse. The sigil awakens. Six people turn to look at their captain.",
    page2: "No beast killed them. On all six bodies is a twin cut, curved like two new moons.",
    page3: "Da Liem looks at the sickles in his hands. The sigil on his back is silent, like something that has just eaten its fill.",
  },
  ch2Intro: {
    title: "Crystal Caverns",
    page0: "Beneath the Root Fiend's trunk, a crack in the rock leads down to the second layer. A jade light glows from below.",
    page1: "Here crystal grows like a forest. Every face of stone reflects a face, and some of them he has forgotten.",
    page2: "The people of the Abyss whisper about a nameless wanderer in the caves. He taps his knives twice before every cut.",
    page3: "Da Liem has the same habit. He just cannot remember who taught it to him.",
  },
  ch2Outro: {
    title: "The Order",
    page0: "The Nameless Shade sinks to his knees in the crystal forest. With his last breath, his eyes clear.",
    page1: "He calls Da Liem by name, in the voice of the teacher who first put sickles in his hands.",
    page2: "Inside his armor is an order bearing the Guildmaster's seal, signed ten years ago, before Da Liem was ever marked.",
    page3: "The guild knew the day the sigil would wake. The guild chose six people to feed it. Then the guild sent Da Liem down.",
  },
  ch3Intro: {
    title: "Sunken Citadel",
    page0: "The third layer opens like a black lake. In its middle stands a fortress flooded to the foot of its walls.",
    page1: "The city bell still tolls the watches. On the walls, armored shapes stand guard over a city with no one left in it.",
    page2: "The guards here ask for no password. They look at the sigil on a stranger's back, then raise their spears.",
    page3: "On the highest tower, a giant leans on a long halberd and looks down. He has been waiting a very long time.",
  },
  ch3Outro: {
    title: "The Last Guard",
    page0: "The City Warden lets go of his halberd. Beneath the rotted armor is a moon sigil, older than any Da Liem has ever seen.",
    page1: "The Root Fiend, his teacher, the keeper of the city. All three once bore the sigil. All three came down into the Abyss, just like him.",
    page2: "The sigil eats every memory and leaves only one task behind. And they keep doing that task forever.",
    page3: "At the foot of the tower, a stone staircase leads down into rising heat, the smell of ash, and the steady ring of a hammer.",
    page4: "Da Liem wonders which layer is waiting for him to stand guard. And who put those guardians there in the first place.",
  },
};

const NPC: Rows = {
  smith: {
    name: "Old Khau",
    role: "Guild Blacksmith",
    idle0: "Bring me what's worn out. I don't forge for dead men.",
    idle1: "A good blade won't save a shaking hand. A dull one will get you killed for sure.",
    idle2: "Don't look at me. Look at those torn gloves of yours.",
    idle3: "This camp used to be crowded. Now it's just me and the anvil.",
    idle4: "Gold in your pocket never cut anyone. Bring me gear, I'll upgrade it.",
    idle5: "Eat. Down here, hunger kills as surely as the beasts.",
  },
  keeper: {
    name: "Tich Nguyet",
    role: "Sigil Keeper",
    idle0: "The sigil is asleep. Don't wake it for nothing.",
    idle1: "Sigil shards are not stones. They still remember who owned them.",
    idle2: "The moon never rises down here. It only waits.",
    idle3: "My hands are cold. You should be used to that by now.",
    idle4: "Every branch of the sigil tree is a road. Every road has a price.",
    idle5: "You ask more questions than before. That is a good sign. Or a bad one.",
  },
  merchant: {
    name: "Mother Xich",
    role: "Abyss Trader",
    idle0: "Got crystals? No? Then step aside, you're blocking my goods.",
    idle1: "The guild drops chests, I fish them out, you pay. Everybody lives.",
    idle2: "Fresh news here. Prices are fresh too.",
    idle3: "You look like you just dug up a grave. Ah, down here that's probably true.",
    idle4: "Ten chests at once and you're sure to get something decent. Mother Xich never cheats anyone more than twice.",
    idle5: "Don't die yet. You still owe me a thank you.",
  },
};

/** Thoại: mỗi id là mảng câu theo đúng thứ tự trong DIALOGUES. */
const DIALOGUE_LINES: Record<string, string[]> = {
  "smith-1": [
    "Still breathing, huh. I figured the guild had sent down one more corpse.",
    "Who are you?",
    "Khau. Guild blacksmith. Last season the Guildmaster shoved me down here to keep this camp.",
    "Whatever you find down there, bring it back. If it suits your hand, I'll make it harder and sharper.",
    "No gold.",
    "Then kill more. Every beast in the Abyss has a bit of gold in its belly.",
  ],
  "smith-2": [
    "You came back alone. Where are the other six?",
    "Dead.",
    "I know. I'm asking whether you know.",
    "Before I came down here, little A Suong had me sharpen her short blade. Said she wanted to cut something worth cutting.",
    "She was young.",
    "Nobody's young down here. Hand me that armor, I'll hammer out the dents. Good gear is worth upgrading forever.",
  ],
  "smith-3": [
    "I went and gathered the bodies. Six people, I buried all six.",
    "You saw the cuts.",
    "Forty years I've been forging sickles. I see a wound, I know the blade.",
    "Why didn't you say anything?",
    "Because you had to see it yourself. And because you still have to live and keep going.",
    "Give me those sickles. The edge is chipped. Chipped from cutting people you knew.",
  ],
  "smith-4": [
    "There's someone on the second layer who taps his knives twice before he cuts, isn't there?",
    "You know him.",
    "Tham Khuyet. I forged his knives myself, grips wrapped in black fish leather.",
    "Ten years ago the guild declared him dead. No body, no ashes, just a sheet of paper.",
    "He isn't dead.",
    "Then finish the job properly. Wear your best armor, he won't go easy on you.",
  ],
  "smith-5": [
    "Sit. There's something I owe you.",
    "Before the eclipse, the guild sent orders down to the camp: prepare a bed for one.",
    "One.",
    "One. I thought they'd made a mistake. I'm old. I wanted to believe they'd made a mistake.",
    "It wasn't your fault.",
    "Whether it was or not, I know my own part. From now on, whatever you bring me, I forge with everything I have. Call it a debt paid to those six kids.",
  ],
  "smith-6": [
    "The City Warden's armor, that riveting style belongs to my master. All three layer guardians were guild people once.",
    "How long have you known?",
    "Since you brought that piece of armor back. And another thing. Have you heard the hammer down those stairs?",
    "Three heavy strokes, one light.",
    "My master struck exactly like that. The guild said he died in the forge. The guild also said Tham Khuyet was dead.",
    "Wear thick armor when you go down there. If you meet him, don't mention my name.",
  ],
  "keeper-1": [
    "You're awake. The sigil on your back is still red.",
    "Who are you?",
    "Tich Nguyet, keeper of sigils. I came down one day after you.",
    "Who sent you?",
    "Someone who wants you alive. Bring me the sigil shards you find, and I will carve them into your sigil tree.",
  ],
  "keeper-2": [
    "You remember now. I can see it on your face.",
    "You're not surprised.",
    "The Blood Moon Sigil does not eat memories. It eats lives, and the day of the eclipse is when it hungers most.",
    "Then why did I forget?",
    "Some things the sigil does not take. People bury them on their own. Sit down. The Vitality branch of the tree will help you stand steadier.",
  ],
  "keeper-3": [
    "The crystal caves unsettle you.",
    "The stone showed me someone. I know him.",
    "The stone down there remembers longer than people do. Don't stare into it too long.",
    "You've been down there.",
    "I have been many places. Where are your shards? The road is long, you will need both the Offense and the Defense branches.",
  ],
  "keeper-4": [
    "The order bears the Guildmaster's seal. Signed ten years ago.",
    "I know.",
    "From the start.",
    "I knew you would come down. I did not know you would live long enough to ask me that.",
    "You're one of the guild.",
    "I am the keeper of sigils. Guilds come and go, the sigils remain. Turn around, your sigil is bleeding again.",
  ],
  "keeper-5": [
    "The Sunken Citadel. I saw it when it was dry, when someone still pulled the bell rope.",
    "When was that?",
    "Long enough ago that you would not believe me.",
    "You don't age.",
    "Sigil keepers do not. The sigil keeps for me exactly what it takes from you.",
  ],
  "keeper-6": [
    "They all bore the sigil. The Root Fiend, my teacher, the City Warden.",
    "Yes.",
    "When the sigil finishes eating, a person becomes a gatekeeper.",
    "When the sigil finishes eating, only one task remains. They keep at it because there is nothing else left to do.",
    "And me?",
    "The City Warden once asked me that very question. Sit down. The fourth layer is hot, and you will need the sigil tree more than ever.",
  ],
  "merchant-1": [
    "Oh, prey that walks on its own. That's rare.",
    "What do you sell, old woman?",
    "Old woman, my foot. It's Mother Xich. I sell chests. The guild drops them down for its soldiers, the soldiers all die, and I fish them out.",
    "And sell them back to the soldiers.",
    "To the living ones, exactly. You get crystals from elite rooms and from winning stages. Bring enough and I'll open a chest for you.",
  ],
  "merchant-2": [
    "Fresh news here. Anyone buying?",
    "No.",
    "Then it's free. The roots in this forest remember blood. Wherever old blood was spilled, they grow thickest.",
    "And?",
    "And where you woke up, the roots were thick as hair. Work out the rest yourself. Second piece of news, also free: open ten chests at once and you're sure to get something Rare.",
  ],
  "merchant-3": [
    "You're white as flour. Finally remembered, huh?",
    "You knew.",
    "Thirty years I've lived in the Abyss. I can smell someone who just killed people they knew.",
    "Why didn't you say?",
    "That news was too expensive, you couldn't afford it. Come on, buy a chest. When you're sad, you spend money.",
  ],
  "merchant-4": [
    "There's a nameless fellow on the second layer. I'll sell you news about him, cheap.",
    "Talk.",
    "He taps his knives twice before he cuts. And he mutters a name while he does it, nobody can make it out.",
    "Twice.",
    "You know him. Had I known, I'd have charged more.",
  ],
  "merchant-5": [
    "Now that you know about the order, I can tell you.",
    "Talk.",
    "A month before the eclipse, I fished out a guild chest. Written on the lid: for Da Liem, one portion.",
    "One portion.",
    "I thought the guild was being stingy. Turns out the guild was planning ahead. I still have that chest. Friendly price for its rightful owner.",
  ],
  "merchant-6": [
    "The Sunken Citadel, eh. My mother used to sell candles to the guards there.",
    "They're corpses.",
    "Corpses need light too. They paid in old silver, minted back when nobody remembers.",
    "And they still paid.",
    "Except the old gate captain, who still owes my mother three candles. If you see him, collect for me. Kidding. Cut him down first, then collect.",
  ],
};

const CHEST: Rows = {
  moon: {
    name: "Moonshade Chest",
    desc: "A chest the guild sends down into the Abyss. Ten in a row guarantee a Rare item, thirty in a row guarantee an Epic.",
  },
};

const CHAPTER: Rows = {
  "2": {
    name: "Crystal Caverns",
    blurb: "The second layer of the Abyss. Jade stone grows like a forest, and every crystal face reflects a face long forgotten.",
  },
  "3": {
    name: "Sunken Citadel",
    blurb: "The third layer of the Abyss. A fortress drowned in black water, its bell still tolling the watch though no one stands guard.",
  },
};

function flatten(kind: string, rows: Rows, out: Record<string, string>): void {
  for (const [id, fields] of Object.entries(rows)) {
    for (const [field, text] of Object.entries(fields)) out[`data.${kind}.${id}.${field}`] = text;
  }
}

export const CONTENT_EN: Record<string, string> = {};
flatten("codexEnemy", CODEX_ENEMY, CONTENT_EN);
flatten("memory", MEMORY, CONTENT_EN);
flatten("story", STORY, CONTENT_EN);
flatten("npc", NPC, CONTENT_EN);
flatten("chest", CHEST, CONTENT_EN);
flatten("chapter", CHAPTER, CONTENT_EN);
for (const [id, lines] of Object.entries(DIALOGUE_LINES)) {
  lines.forEach((text, i) => {
    CONTENT_EN[`data.dialogue.${id}.line${i}`] = text;
  });
}

registerStrings("en", CONTENT_EN);
