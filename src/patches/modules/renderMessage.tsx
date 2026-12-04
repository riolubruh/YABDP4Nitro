import { BetterDiscord } from "@shared/*";
import {EMOJI_HYPERLINK_REGEX, EMOJI_ID_FROM_URL_REGEX, EMOJI_PREFIX} from "@utils/*";
import SettingsStore from "../../global/stores/SettingsStore.ts";
const { React } = BetterDiscord;

const MessageEmoji = BetterDiscord.Webpack.getByStrings(
	",nudgeAlignIntoViewport:!0,position:",
	"jumboable?",
	{ searchExports: true }
);

export default {
	name: "Render Message",
	description: "Replaces hyperlinked emojis with fakemoji.",
	ids: undefined, // array of entry ids
	waitFor: [BetterDiscord.Webpack.Filters.bySource(".SEND_FAILED,")], // filters to wait for.
	apply(finale, patcher) {
		const mod = Object.values(finale.modules[0]).find((o) => typeof o === "object");

		patcher.before(mod, "type", (_: any, [args]: any) => {
			if (!SettingsStore.get("fakeInlineVencordEmotes")) return;

			args?.content?.props?.parsed?.ast?.forEach?.(ast => {
				ast?.value?.forEach?.((paragraph) => {
					if(paragraph?.type == "link" && paragraph?.value?.url?.startsWith?.(EMOJI_PREFIX)){
						if (
							!paragraph.value?.url ||
							!paragraph.value?.url?.startsWith(EMOJI_PREFIX) ||
							args.message.content.replace(EMOJI_HYPERLINK_REGEX, "").trim() == "" ||
							!args.message.content.includes(`](${paragraph.value.url})`)
						)
							return;
						const emojiName = paragraph?.value?.text?.[0].value ?? "unknownEmoji";
						paragraph.type = "emoji";
						paragraph.value = {
							"type": "custom",
							"value": {
								"animated": true,
								"name": emojiName,
								"id": paragraph.value.url.match(EMOJI_ID_FROM_URL_REGEX).find(Boolean)
							}
						}
					}
				});
			});
		});
	},
};
