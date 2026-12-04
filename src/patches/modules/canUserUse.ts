import SettingsStore from "../../global/stores/SettingsStore.ts";
import { BetterDiscord } from "@shared/*";

const bypassMap: Record<number, string> = {
	1: "emojiBypass",
	2: "emojiBypass",
	4: "soundmojiEnabled",
	17: "clientThemes",
	27: "unlockAppIcons"
};

const canUserUse = BetterDiscord.Webpack.getMangled(
	BetterDiscord.Webpack.Filters.bySource("isPremiumWithFractionalPremiumOnly", "hasPremiumTypeOverride", "perks"),
	{
		canUserUse: (x) =>
			typeof x === "function" && x.toString?.().includes?.("isPremiumWithFractionalPremiumOnly"),
	},
	{ mapDeclarations: true }
);

export default {
	name: "canUserUse",
	description: "Unlocks nitro-locked features based on settings.",
	apply(finale: any, patcher: any) {
		patcher.instead(canUserUse, "canUserUse", (_, [featureId, user], originalFunction) => {
			const settingKey = bypassMap[featureId];
			if (settingKey && SettingsStore.get(settingKey)) return true;
			return originalFunction(featureId, user);
		});
	},
};
