// Generated from sim/layout.blood by `npm run build:sim`. Do not edit.


// World
/** Net water volume at full level (L). */
export const W_VOL = 0;
/** Water temperature (C). */
export const W_TEMP = 1;
/** Thermostat target (C). */
export const W_TSET = 2;
/** Room temperature (C). */
export const W_TROOM = 3;
/** Total ammonia nitrogen (mg N/L). */
export const W_TAN = 4;
/** Nitrite (mg N/L). */
export const W_NO2 = 5;
/** Nitrate (mg N/L). */
export const W_NO3 = 6;
/** Phosphate (mg P/L). */
export const W_PO4 = 7;
/** Trace nutrients, as iron equivalent (mg/L). */
export const W_FE = 8;
/** Dissolved oxygen (mg/L). */
export const W_O2 = 9;
/** Dissolved carbon dioxide (mg/L). */
export const W_CO2 = 10;
/** Carbonate hardness (dKH). */
export const W_KH = 11;
/** General hardness (dGH). */
export const W_GH = 12;
/** Derived from KH and CO2. */
export const W_PH = 13;
/** Derived toxic un-ionised ammonia (mg N/L). */
export const W_NH3 = 14;
/** Derived oxygen saturation at this temperature (mg/L). */
export const W_O2SAT = 15;
/** Lamp intensity setting (0..1). */
export const W_LIGHT = 16;
/** Lamp output right now (0..1). */
export const W_LIGHTNOW = 17;
/** Hour of the day (0..24). */
export const W_HOUR = 18;
/** Hours since the tank was set up. */
export const W_AGE = 19;
/** Hour the lamp starts. */
export const W_DAWN = 20;
/** Hour the lamp ends. */
export const W_DUSK = 21;
/** 1 when the lamp follows the photoperiod. */
export const W_AUTOLIGHT = 22;
/** Filter flow setting (0..1). */
export const W_FILTER = 23;
/** Filter clogging (0..1). */
export const W_CLOG = 24;
/** Air stone running (0/1). */
export const W_AIR = 25;
/** Carbon dioxide dosing setting (0..1). */
export const W_CO2INJ = 26;
/** Ammonia oxidiser capacity (mg N/h). */
export const W_AOB = 27;
/** Nitrite oxidiser capacity (mg N/h). */
export const W_NOB = 28;
/** Decomposing organic nitrogen (mg N). */
export const W_DETRITUS = 29;
/** Cloudiness (0..1). */
export const W_TURB = 30;
/** Tannin tint (0..1). */
export const W_TANNIN = 31;
/** Algae film on the glass (0..1). */
export const W_ALGGLASS = 32;
/** Algae on rocks and wood (0..1). */
export const W_ALGSURF = 33;
/** Share of the surface covered by floating plants (0..1). */
export const W_COVER = 34;
/** Dry plant mass (g). */
export const W_PLANTMASS = 35;
/** Net oxygen from plants (mg/h). */
export const W_PLANTO2 = 36;
/** Water change: 0 idle, 1 draining, 2 filling. */
export const W_WCPHASE = 37;
/** Water change: fraction to replace. */
export const W_WCFRAC = 38;
/** Water level relative to full (0..1). */
export const W_LEVEL = 39;
/** New water temperature. */
export const W_WCTEMP = 40;
/** New water KH. */
export const W_WCKH = 41;
/** New water GH. */
export const W_WCGH = 42;
/** New water nitrate. */
export const W_WCNO3 = 43;
/** Half width (dm). */
export const W_TX = 44;
/** Water height at full level (dm). */
export const W_TY = 45;
/** Half depth (dm). */
export const W_TZ = 46;
/** Distance grid cells x. */
export const W_GNX = 47;
/** Distance grid cells y. */
export const W_GNY = 48;
/** Distance grid cells z. */
export const W_GNZ = 49;
/** Distance grid cell size (dm). */
export const W_GCELL = 50;
/** Height map cells x. */
export const W_HNX = 51;
/** Height map cells z. */
export const W_HNZ = 52;
/** Number of hiding spots. */
export const W_NHIDE = 53;
/** X of the filter outlet. */
export const W_FLOWX = 54;
/** Random state. */
export const W_RNG = 55;
/** Seconds of motion simulated. */
export const W_TIME = 56;
/** Next organism id. */
export const W_NEXTID = 57;
/** Number of queued events. */
export const W_EVN = 58;
/** Seconds of recent disturbance (glass tap, hand in tank). */
export const W_DISTURB = 59;
/** 1 when the automatic feeder is on. */
export const W_AUTOFEED = 60;
/** Portions the feeder wants dropped now. */
export const W_FEEDDUE = 61;
/** Derived stocking load (g fish per 100 L). */
export const W_CROWD = 62;
/** Derived living fish. */
export const W_NFISH = 63;
/** Derived living invertebrates. */
export const W_NINV = 64;
/** 1 when the substrate buffers pH and feeds roots. */
export const W_SOIL = 65;
/** Nutrient charge left in the soil (0..1). */
export const W_SOILN = 66;
/** Amount of tannin leaching wood. */
export const W_WOOD = 67;
/** Air stone x. */
export const W_AIRX = 68;
/** Air stone z. */
export const W_AIRZ = 69;
/** Hour stamp of the last automatic meal. */
export const W_LASTFEED = 70;
/** Values per record. */
export const W_STRIDE = 96;

// Organisms
/** 0 empty, 1 alive, 2 dead body. */
export const F_ALIVE = 0;
/** Persistent identity. */
export const F_ID = 1;
/** Species index. */
export const F_SP = 2;
/** Position. */
export const F_X = 3;
/** Position. */
export const F_Y = 4;
/** Position. */
export const F_Z = 5;
/** Velocity. */
export const F_VX = 6;
/** Velocity. */
export const F_VY = 7;
/** Velocity. */
export const F_VZ = 8;
/** Heading. */
export const F_YAW = 9;
/** Nose up or down. */
export const F_PITCH = 10;
/** Up vector. */
export const F_UX = 11;
/** Up vector. */
export const F_UY = 12;
/** Up vector. */
export const F_UZ = 13;
/** Tail beat phase. */
export const F_PHASE = 14;
/** Tail beat amplitude (0..1). */
export const F_AMP = 15;
/** Body curvature from turning. */
export const F_BEND = 16;
/** Fin spread (0..1). */
export const F_FIN = 17;
/** Behaviour, see ST_*. */
export const F_STATE = 18;
/** Seconds until the next decision. */
export const F_TIMER = 19;
/** Goal. */
export const F_GX = 20;
/** Goal. */
export const F_GY = 21;
/** Goal. */
export const F_GZ = 22;
/** 0 full, 1 starving. */
export const F_HUNGER = 23;
/** 0..1. */
export const F_HEALTH = 24;
/** 0..1. */
export const F_STRESS = 25;
/** Days. */
export const F_AGE = 26;
/** Length relative to an adult. */
export const F_SIZE = 27;
/** 0 female, 1 male. */
export const F_SEX = 28;
/** Personality 0..1. */
export const F_BOLD = 29;
/** Personality 0..1. */
export const F_ACTIVE = 30;
/** Personality 0..1. */
export const F_SOCIAL = 31;
/** Home or territory centre. */
export const F_HX = 32;
/** Home or territory centre. */
export const F_HY = 33;
/** Home or territory centre. */
export const F_HZ = 34;
/** Per animal random 0..1. */
export const F_SEED = 35;
/** Surface a crawler sits on, see SF_*. */
export const F_SURF = 36;
/** Organism or food slot being pursued. */
export const F_TARGET = 37;
/** Illness severity 0..1. */
export const F_ILL = 38;
/** Nitrogen still to be excreted (mg). */
export const F_GUT = 39;
/** Days of gestation, or 0. */
export const F_BROOD = 40;
/** Seconds until it may chase or hunt again. */
export const F_COOL = 41;
/** Hours since death. */
export const F_DEADT = 42;
/** Largest current stressor, see CA_*. */
export const F_CAUSE = 43;
/** Smoothed forward speed. */
export const F_SPD = 44;
/** Seconds of recent harassment. */
export const F_CHASED = 45;
/** Conspecifics in the tank. */
export const F_MATES = 46;
/** Seconds left of a mouth movement. */
export const F_BITE = 47;
/** Smoothed steering. */
export const F_SX = 48;
/** Smoothed steering. */
export const F_SY = 49;
/** Smoothed steering. */
export const F_SZ = 50;
/** Turning speed (rad/s). */
export const F_SPIN = 51;
/** Curvature of the rear body, which follows the front through a turn. */
export const F_TRAIL = 52;
/** Values per record. */
export const F_STRIDE = 56;

// Species
/** Adult length (dm). */
export const SP_LEN = 0;
/** Adult mass (g). */
export const SP_MASS = 1;
/** Cruising speed (dm/s). */
export const SP_CRUISE = 2;
/** Top speed (dm/s). */
export const SP_BURST = 3;
/** Turn rate (rad/s). */
export const SP_TURN = 4;
/** 0 swimmer, 1 hoverer, 2 bottom dweller, 3 clinging grazer, 4 shrimp, 5 snail. */
export const SP_MODE = 5;
/** Lower edge of the preferred band (0..1 of the column). */
export const SP_YLO = 6;
/** Upper edge of the preferred band. */
export const SP_YHI = 7;
/** Shoaling drive (0..1). */
export const SP_SCHOOL = 8;
/** Preferred spacing (body lengths). */
export const SP_SPACE = 9;
/** Smallest comfortable group. */
export const SP_GROUP = 10;
/** Territory radius (dm), 0 when not territorial. */
export const SP_TERR = 11;
/** Aggression (0..1). */
export const SP_AGGR = 12;
/** Aggression towards its own males (0..1). */
export const SP_RIVAL = 13;
/** 1 when active at night. */
export const SP_NOCT = 14;
/** Temperature range. */
export const SP_TLO = 15;
/** Temperature range. */
export const SP_THI = 16;
/** PH range. */
export const SP_PLO = 17;
/** PH range. */
export const SP_PHI = 18;
/** Hardness range (dGH). */
export const SP_GLO = 19;
/** Hardness range (dGH). */
export const SP_GHI = 20;
/** Lowest comfortable oxygen (mg/L). */
export const SP_O2LO = 21;
/** Sensitivity to nitrogen waste. */
export const SP_SENS = 22;
/** Appetite for flakes. */
export const SP_EFLAKE = 23;
/** Appetite for pellets. */
export const SP_EPELLET = 24;
/** Appetite for wafers. */
export const SP_EWAFER = 25;
/** Appetite for frozen food. */
export const SP_EFROZEN = 26;
/** Appetite for live food. */
export const SP_ELIVE = 27;
/** Appetite for algae. */
export const SP_EALGAE = 28;
/** Longest prey it can swallow (dm). */
export const SP_GAPE = 29;
/** Lifespan (days). */
export const SP_LIFE = 30;
/** 0 none, 1 livebearer, 2 shrimp. */
export const SP_BREED = 31;
/** 1 when it breathes air at the surface. */
export const SP_AIRBR = 32;
/** How strongly it moves in bursts and glides. */
export const SP_INTER = 33;
/** 1 fish, 0 invertebrate. */
export const SP_FISH = 34;
/** Values per record. */
export const SP_STRIDE = 40;

// Food
/** 0 empty, 1 flake, 2 pellet, 3 wafer, 4 frozen, 5 live. */
export const FD_KIND = 0;
/** Position. */
export const FD_X = 1;
/** Position. */
export const FD_Y = 2;
/** Position. */
export const FD_Z = 3;
/** Velocity. */
export const FD_VX = 4;
/** Velocity. */
export const FD_VY = 5;
/** Velocity. */
export const FD_VZ = 6;
/** Nitrogen left (mg). */
export const FD_MASS = 7;
/** Nitrogen at the start (mg). */
export const FD_MASS0 = 8;
/** Seconds in the water. */
export const FD_AGE = 9;
/** Seconds until a floating flake sinks. */
export const FD_SOAK = 10;
/** Random 0..1. */
export const FD_SEED = 11;
/** 1 when lying on the bottom. */
export const FD_REST = 12;
/** Values per record. */
export const FD_STRIDE = 16;

// Plants
/** 0 empty, 1 growing. */
export const P_ALIVE = 0;
/** Plant species index. */
export const P_KIND = 1;
/** Position. */
export const P_X = 2;
/** Position of the crown. */
export const P_Y = 3;
/** Position. */
export const P_Z = 4;
/** Size relative to a mature plant. */
export const P_SIZE = 5;
/** 0..1. */
export const P_HEALTH = 6;
/** Light received (0..1). */
export const P_LIGHT = 7;
/** Limiting factor, 0 none 1 light 2 CO2 3 nitrogen 4 phosphate 5 trace. */
export const P_LIMIT = 8;
/** Days. */
export const P_AGE = 9;
/** Current relative growth per day. */
export const P_RATE = 10;
/** Size chosen by the keeper. */
export const P_SCALE = 11;
/** Values per record. */
export const P_STRIDE = 16;

// Plant species
/** Largest relative growth (per day). */
export const PS_GROWTH = 0;
/** Dry mass when mature (g). */
export const PS_MASS = 1;
/** Mature height (dm). */
export const PS_HEIGHT = 2;
/** Mature radius (dm). */
export const PS_RADIUS = 3;
/** Light half saturation (0..1). */
export const PS_IK = 4;
/** CO2 half saturation (mg/L). */
export const PS_KC = 5;
/** Share of nutrients taken from the substrate. */
export const PS_ROOT = 6;
/** 1 when it floats. */
export const PS_FLOAT = 7;
/** Values per record. */
export const PS_STRIDE = 12;

// Behaviour states
export const ST_CRUISE = 0;
export const ST_EXPLORE = 1;
export const ST_FEED = 2;
export const ST_HIDE = 3;
export const ST_REST = 4;
export const ST_CHASE = 5;
export const ST_FLEE = 6;
export const ST_GRAZE = 7;
export const ST_HUNT = 8;
export const ST_GULP = 9;
export const ST_DEAD = 10;

// Surfaces a crawler can hold on to
export const SF_FLOOR = 0;
export const SF_FRONT = 1;
export const SF_BACK = 2;
export const SF_LEFT = 3;
export const SF_RIGHT = 4;
export const SF_NONE = 5;

// Stress and death causes
export const CA_NONE = 0;
export const CA_TEMP = 1;
export const CA_PH = 2;
export const CA_HARDNESS = 3;
export const CA_AMMONIA = 4;
export const CA_NITRITE = 5;
export const CA_NITRATE = 6;
export const CA_OXYGEN = 7;
export const CA_ALONE = 8;
export const CA_CROWDED = 9;
export const CA_HARASSED = 10;
export const CA_HUNGER = 11;
export const CA_AGE = 12;
export const CA_ILLNESS = 13;
export const CA_PREDATION = 14;

// Events: kind, species, organism id, cause
export const EV_NONE = 0;
export const EV_DEATH = 1;
export const EV_BIRTH = 2;
export const EV_EATEN = 3;
export const EV_ILL = 4;
export const EV_ATE = 5;
export const EV_WATERDONE = 6;
/** Most events kept between two reads. */
export const EV_MAX = 32;
/** Values per event. */
export const EV_STRIDE = 4;
