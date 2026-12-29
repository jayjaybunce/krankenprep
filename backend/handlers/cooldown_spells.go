package handlers

// Cooldowns tracked in player reviews: each spec's major offensive (or, for
// healers, throughput) cooldowns and its personal defensives. Tanks' big
// mitigation cooldowns count as defensives. Raid-wide cooldowns, externals
// and short rotational buttons are left out.
//
// Spell ids, names and icons come from the casts of top Mythic players in
// The Venomous Abyss (December 2026); base cooldowns and charges from the
// game's spell data (wago.tools, SpellCooldowns / SpellCategory). Talents
// shorten many of these, so reviews prefer the gap seen between casts in
// top logs over the base value. Check this list each patch.

type cdKind string

const (
	cdMajor     cdKind = "major"
	cdDefensive cdKind = "defensive"
)

type cooldownSpell struct {
	ID              int
	Name            string
	Icon            string
	Kind            cdKind
	BaseCooldownSec int
	Charges         int
	// Other spell ids that are the same cooldown (talent or form variants).
	Variants []int
}

// Keyed by Warcraft Logs' spec icon name, e.g. "Mage-Arcane".
var specCooldowns = map[string][]cooldownSpell{
	"DeathKnight-Blood": {
		{ID: 55233, Name: "Vampiric Blood", Icon: "spell_shadow_lifedrain.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 49028, Name: "Dancing Rune Weapon", Icon: "inv_sword_07.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 48707, Name: "Anti-Magic Shell", Icon: "spell_shadow_antimagicshell.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 48792, Name: "Icebound Fortitude", Icon: "spell_deathknight_iceboundfortitude.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 49039, Name: "Lichborne", Icon: "spell_shadow_raisedead.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 48743, Name: "Death Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"DeathKnight-Frost": {
		{ID: 51271, Name: "Pillar of Frost", Icon: "ability_deathknight_pillaroffrost.jpg", Kind: cdMajor, BaseCooldownSec: 45, Charges: 1},
		{ID: 1249658, Name: "Breath of Sindragosa", Icon: "spell_deathknight_breathofsindragosa.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 279302, Name: "Frostwyrm's Fury", Icon: "achievement_boss_sindragosa.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1, Variants: []int{1265384}},
		{ID: 48707, Name: "Anti-Magic Shell", Icon: "spell_shadow_antimagicshell.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 48792, Name: "Icebound Fortitude", Icon: "spell_deathknight_iceboundfortitude.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 49039, Name: "Lichborne", Icon: "spell_shadow_raisedead.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 48743, Name: "Death Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"DeathKnight-Unholy": {
		{ID: 42650, Name: "Army of the Dead", Icon: "spell_deathknight_armyofthedead.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 1233448, Name: "Dark Transformation", Icon: "achievement_boss_festergutrotface.jpg", Kind: cdMajor, BaseCooldownSec: 45, Charges: 1},
		{ID: 48707, Name: "Anti-Magic Shell", Icon: "spell_shadow_antimagicshell.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 48792, Name: "Icebound Fortitude", Icon: "spell_deathknight_iceboundfortitude.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 49039, Name: "Lichborne", Icon: "spell_shadow_raisedead.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 48743, Name: "Death Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"DemonHunter-Devourer": {
		{ID: 1246167, Name: "The Hunt", Icon: "inv_12_voiddh_ability_thehunt.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 1234195, Name: "Void Nova", Icon: "inv_12_voiddh_ability_voidnova.jpg", Kind: cdMajor, BaseCooldownSec: 45, Charges: 1},
		{ID: 198589, Name: "Blur", Icon: "ability_demonhunter_blur.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"DemonHunter-Havoc": {
		{ID: 200166, Name: "Metamorphosis", Icon: "spell_frost_stun.jpg", Kind: cdMajor, BaseCooldownSec: 0, Charges: 1},
		{ID: 370965, Name: "The Hunt", Icon: "inv_ability_demonhunter_thehunt.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1, Variants: []int{370966}},
		{ID: 198589, Name: "Blur", Icon: "ability_demonhunter_blur.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"DemonHunter-Vengeance": {
		{ID: 204021, Name: "Fiery Brand", Icon: "ability_demonhunter_fierybrand.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 187827, Name: "Metamorphosis", Icon: "ability_demonhunter_metamorphasistank.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Druid-Balance": {
		{ID: 102560, Name: "Incarnation: Chosen of Elune", Icon: "spell_druid_incarnation.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1, Variants: []int{194223, 383410, 390414}},
		{ID: 22812, Name: "Barkskin", Icon: "spell_nature_stoneclawtotem.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Druid-Feral": {
		{ID: 106951, Name: "Berserk", Icon: "ability_druid_berserk.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1, Variants: []int{102543}},
		{ID: 391528, Name: "Convoke the Spirits", Icon: "inv_ability_druid_convokethespirits.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 22812, Name: "Barkskin", Icon: "spell_nature_stoneclawtotem.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 61336, Name: "Survival Instincts", Icon: "ability_druid_tigersroar.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
	},
	"Druid-Guardian": {
		{ID: 102558, Name: "Incarnation: Guardian of Ursoc", Icon: "spell_druid_incarnation.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
		{ID: 61336, Name: "Survival Instincts", Icon: "ability_druid_tigersroar.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
		{ID: 22812, Name: "Barkskin", Icon: "spell_nature_stoneclawtotem.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Druid-Restoration": {
		{ID: 391528, Name: "Convoke the Spirits", Icon: "inv_ability_druid_convokethespirits.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 22812, Name: "Barkskin", Icon: "spell_nature_stoneclawtotem.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Evoker-Augmentation": {
		{ID: 403631, Name: "Breath of Eons", Icon: "ability_evoker_breathofeons.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 404977, Name: "Time Skip", Icon: "ability_evoker_timeskip.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1},
		{ID: 363916, Name: "Obsidian Scales", Icon: "inv_artifact_dragonscales.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Evoker-Devastation": {
		{ID: 375087, Name: "Dragonrage", Icon: "ability_evoker_dragonrage.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 363916, Name: "Obsidian Scales", Icon: "inv_artifact_dragonscales.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Evoker-Preservation": {
		{ID: 370537, Name: "Stasis (Store)", Icon: "ability_evoker_stasis.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 363916, Name: "Obsidian Scales", Icon: "inv_artifact_dragonscales.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Hunter-BeastMastery": {
		{ID: 19574, Name: "Bestial Wrath", Icon: "ability_druid_ferociousbite.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 264735, Name: "Survival of the Fittest", Icon: "spell_nature_spiritarmor.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 109304, Name: "Exhilaration", Icon: "ability_hunter_onewithnature.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 186265, Name: "Aspect of the Turtle", Icon: "ability_hunter_pet_turtle.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
	},
	"Hunter-Marksmanship": {
		{ID: 288613, Name: "Trueshot", Icon: "ability_trueshot.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 264735, Name: "Survival of the Fittest", Icon: "spell_nature_spiritarmor.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 109304, Name: "Exhilaration", Icon: "ability_hunter_onewithnature.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 186265, Name: "Aspect of the Turtle", Icon: "ability_hunter_pet_turtle.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
	},
	"Hunter-Survival": {
		{ID: 1250646, Name: "Takedown", Icon: "inv12_ability_hunter_takedown.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1, Variants: []int{1253859}},
		{ID: 1261193, Name: "Boomstick", Icon: "inv_musket_04.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 264735, Name: "Survival of the Fittest", Icon: "spell_nature_spiritarmor.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 109304, Name: "Exhilaration", Icon: "ability_hunter_onewithnature.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 186265, Name: "Aspect of the Turtle", Icon: "ability_hunter_pet_turtle.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
	},
	"Mage-Arcane": {
		{ID: 365350, Name: "Arcane Surge", Icon: "ability_mage_arcanesurge.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 414658, Name: "Ice Cold", Icon: "spell_fire_bluefire.jpg", Kind: cdDefensive, BaseCooldownSec: 240, Charges: 1, Variants: []int{45438}},
		{ID: 342245, Name: "Alter Time", Icon: "spell_mage_altertime.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 55342, Name: "Mirror Image", Icon: "spell_magic_lesserinvisibilty.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 110959, Name: "Greater Invisibility", Icon: "ability_mage_greaterinvisibility.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Mage-Fire": {
		{ID: 190319, Name: "Combustion", Icon: "spell_fire_sealoffire.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 414658, Name: "Ice Cold", Icon: "spell_fire_bluefire.jpg", Kind: cdDefensive, BaseCooldownSec: 240, Charges: 1, Variants: []int{45438}},
		{ID: 342245, Name: "Alter Time", Icon: "spell_mage_altertime.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 55342, Name: "Mirror Image", Icon: "spell_magic_lesserinvisibilty.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 110959, Name: "Greater Invisibility", Icon: "ability_mage_greaterinvisibility.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Mage-Frost": {
		{ID: 84714, Name: "Frozen Orb", Icon: "spell_frost_frozenorb.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 205021, Name: "Ray of Frost", Icon: "ability_mage_rayoffrost.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 414658, Name: "Ice Cold", Icon: "spell_fire_bluefire.jpg", Kind: cdDefensive, BaseCooldownSec: 240, Charges: 1, Variants: []int{45438}},
		{ID: 342245, Name: "Alter Time", Icon: "spell_mage_altertime.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 55342, Name: "Mirror Image", Icon: "spell_magic_lesserinvisibilty.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 110959, Name: "Greater Invisibility", Icon: "ability_mage_greaterinvisibility.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Monk-Brewmaster": {
		{ID: 132578, Name: "Invoke Niuzao, the Black Ox", Icon: "spell_monk_brewmaster_spec.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 115203, Name: "Fortifying Brew", Icon: "ability_monk_fortifyingale_new.jpg", Kind: cdDefensive, BaseCooldownSec: 360, Charges: 1},
	},
	"Monk-Mistweaver": {
		{ID: 322118, Name: "Invoke Yu'lon, the Jade Serpent", Icon: "ability_monk_dragonkick.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 443028, Name: "Celestial Conduit", Icon: "inv_ability_conduitofthecelestialsmonk_celestialconduit.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 115203, Name: "Fortifying Brew", Icon: "ability_monk_fortifyingale_new.jpg", Kind: cdDefensive, BaseCooldownSec: 360, Charges: 1},
	},
	"Monk-Windwalker": {
		{ID: 123904, Name: "Invoke Xuen, the White Tiger", Icon: "ability_monk_summontigerstatue.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 1249625, Name: "Zenith", Icon: "inv_ability_monk_weaponsoforder.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 2},
		{ID: 443028, Name: "Celestial Conduit", Icon: "inv_ability_conduitofthecelestialsmonk_celestialconduit.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 122470, Name: "Touch of Karma", Icon: "ability_monk_touchofkarma.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 115203, Name: "Fortifying Brew", Icon: "ability_monk_fortifyingale_new.jpg", Kind: cdDefensive, BaseCooldownSec: 360, Charges: 1},
	},
	"Paladin-Holy": {
		{ID: 31884, Name: "Avenging Wrath", Icon: "spell_holy_avenginewrath.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1, Variants: []int{216331}},
		{ID: 498, Name: "Divine Protection", Icon: "spell_holy_divineprotection.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 642, Name: "Divine Shield", Icon: "spell_holy_divineshield.jpg", Kind: cdDefensive, BaseCooldownSec: 300, Charges: 1},
	},
	"Paladin-Protection": {
		{ID: 389539, Name: "Sentinel", Icon: "spell_holy_holynova.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 31850, Name: "Ardent Defender", Icon: "spell_holy_ardentdefender.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 86659, Name: "Guardian of Ancient Kings", Icon: "spell_holy_heroism.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1, Variants: []int{212641}},
		{ID: 642, Name: "Divine Shield", Icon: "spell_holy_divineshield.jpg", Kind: cdDefensive, BaseCooldownSec: 300, Charges: 1},
	},
	"Paladin-Retribution": {
		{ID: 31884, Name: "Avenging Wrath", Icon: "spell_holy_avenginewrath.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1, Variants: []int{231895}},
		{ID: 403876, Name: "Divine Protection", Icon: "spell_holy_divineprotection.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
		{ID: 642, Name: "Divine Shield", Icon: "spell_holy_divineshield.jpg", Kind: cdDefensive, BaseCooldownSec: 300, Charges: 1},
	},
	"Priest-Discipline": {
		{ID: 472433, Name: "Evangelism", Icon: "spell_holy_divineillumination.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 19236, Name: "Desperate Prayer", Icon: "spell_holy_testoffaith.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Priest-Holy": {
		{ID: 200183, Name: "Apotheosis", Icon: "ability_priest_ascension.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 19236, Name: "Desperate Prayer", Icon: "spell_holy_testoffaith.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Priest-Shadow": {
		{ID: 228260, Name: "Voidform", Icon: "spell_priest_void-blast.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1, Variants: []int{391109}},
		{ID: 47585, Name: "Dispersion", Icon: "spell_shadow_dispersion.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 19236, Name: "Desperate Prayer", Icon: "spell_holy_testoffaith.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
	},
	"Rogue-Assassination": {
		{ID: 360194, Name: "Deathmark", Icon: "ability_rogue_deathmark.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 31224, Name: "Cloak of Shadows", Icon: "spell_shadow_nethercloak.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 5277, Name: "Evasion", Icon: "spell_shadow_shadowward.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Rogue-Outlaw": {
		{ID: 13750, Name: "Adrenaline Rush", Icon: "spell_shadow_shadowworddominate.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1},
		{ID: 381989, Name: "Keep It Rolling", Icon: "ability_rogue_keepitrolling.jpg", Kind: cdMajor, BaseCooldownSec: 360, Charges: 1},
		{ID: 31224, Name: "Cloak of Shadows", Icon: "spell_shadow_nethercloak.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 5277, Name: "Evasion", Icon: "spell_shadow_shadowward.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Rogue-Subtlety": {
		{ID: 121471, Name: "Shadow Blades", Icon: "inv_knife_1h_grimbatolraid_d_03.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 31224, Name: "Cloak of Shadows", Icon: "spell_shadow_nethercloak.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
		{ID: 5277, Name: "Evasion", Icon: "spell_shadow_shadowward.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Shaman-Elemental": {
		{ID: 114050, Name: "Ascendance", Icon: "8026697.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1},
		{ID: 108271, Name: "Astral Shift", Icon: "ability_shaman_astralshift.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Shaman-Enhancement": {
		{ID: 114051, Name: "Ascendance", Icon: "8026696.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1},
		{ID: 108271, Name: "Astral Shift", Icon: "ability_shaman_astralshift.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Shaman-Restoration": {
		{ID: 114052, Name: "Ascendance", Icon: "8026698.jpg", Kind: cdMajor, BaseCooldownSec: 180, Charges: 1},
		{ID: 108271, Name: "Astral Shift", Icon: "ability_shaman_astralshift.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Warlock-Affliction": {
		{ID: 205180, Name: "Summon Darkglare", Icon: "inv_beholderwarlock.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 442726, Name: "Malevolence", Icon: "inv_ability_hellcallerwarlock_malevolence.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 104773, Name: "Unending Resolve", Icon: "spell_shadow_demonictactics.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
		{ID: 108416, Name: "Dark Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Warlock-Demonology": {
		{ID: 265187, Name: "Summon Demonic Tyrant", Icon: "inv_summondemonictyrant.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 1276452, Name: "Grimoire: Imp Lord", Icon: "inv_imp3_purple.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 104773, Name: "Unending Resolve", Icon: "spell_shadow_demonictactics.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
		{ID: 108416, Name: "Dark Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Warlock-Destruction": {
		{ID: 1122, Name: "Summon Infernal", Icon: "spell_shadow_summoninfernal.jpg", Kind: cdMajor, BaseCooldownSec: 120, Charges: 1},
		{ID: 442726, Name: "Malevolence", Icon: "inv_ability_hellcallerwarlock_malevolence.jpg", Kind: cdMajor, BaseCooldownSec: 60, Charges: 1},
		{ID: 104773, Name: "Unending Resolve", Icon: "spell_shadow_demonictactics.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
		{ID: 108416, Name: "Dark Pact", Icon: "spell_shadow_deathpact.jpg", Kind: cdDefensive, BaseCooldownSec: 60, Charges: 1},
	},
	"Warrior-Arms": {
		{ID: 107574, Name: "Avatar", Icon: "warrior_talent_icon_avatar.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 446035, Name: "Bladestorm", Icon: "ability_warrior_bladestorm.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 118038, Name: "Die by the Sword", Icon: "ability_warrior_challange.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Warrior-Fury": {
		{ID: 1719, Name: "Recklessness", Icon: "warrior_talent_icon_innerrage.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 107574, Name: "Avatar", Icon: "warrior_talent_icon_avatar.jpg", Kind: cdMajor, BaseCooldownSec: 90, Charges: 1},
		{ID: 184364, Name: "Enraged Regeneration", Icon: "ability_warrior_focusedrage.jpg", Kind: cdDefensive, BaseCooldownSec: 120, Charges: 1},
	},
	"Warrior-Protection": {
		{ID: 107574, Name: "Avatar", Icon: "warrior_talent_icon_avatar.jpg", Kind: cdDefensive, BaseCooldownSec: 90, Charges: 1},
		{ID: 871, Name: "Shield Wall", Icon: "ability_warrior_shieldwall.jpg", Kind: cdDefensive, BaseCooldownSec: 180, Charges: 1},
	},
}
