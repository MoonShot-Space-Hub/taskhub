/**
 * Emojis for reacting to a chat message. The five quick ones show first (one tap);
 * "+" opens the full list below, grouped like WhatsApp's own picker. A plain list,
 * no extra package.
 */

export const QUICK_REACTIONS = ["👍", "✅", "🙏", "❤️", "😂"] as const;

/** A space-separated list of emojis, read as an array (keeps the lists short). */
const words = (list: string) => list.split(" ");

export const EMOJI_GROUPS: {
  key: "smileys" | "gestures" | "hearts" | "work" | "symbols";
  emojis: string[];
}[] = [
  {
    key: "smileys",
    emojis: words(
      "😀 😃 😄 😁 😆 😅 🤣 😂 🙂 😉 😊 😇 🥰 😍 🤩 😘 😋 😛 😜 🤪 🤗 🤭 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤯 🥳 😎 🤓 😕 😟 😮 😲 😳 🥺 😢 😭 😱 😖 😣 😞 😓 😩 😫 😤 😡 😠 🤬",
    ),
  },
  {
    key: "gestures",
    emojis: words(
      "👍 👎 👌 🤌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 👋 👏 🙌 👐 🤲 🤝 🙏 ✍️ 💪 🫡 🫶 🙋 🙆 🙅 🤷 🤦 🙇 💁 🧠",
    ),
  },
  {
    key: "hearts",
    emojis: words("❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 🌹 🌸 🌼 🌻 ⭐ 🌟"),
  },
  {
    key: "work",
    emojis: words(
      "✅ ☑️ ✔️ ❌ ❎ ⚠️ 🚫 ⏳ ⌛ ⏰ 📅 📌 📍 📎 📝 📄 📊 📈 📉 💼 📁 🗂️ 📞 📱 💻 🖥️ 📧 📢 📣 💡 🔍 🔒 🔑 💰 🎯 🚀 🏆 🥇 🎉 🎊 🎁 ☕ 🍵 🍰 🍕 🔥 💯 ⚡",
    ),
  },
  {
    key: "symbols",
    emojis: words(
      "👀 💬 💭 🗨️ ❓ ❗ ‼️ ⁉️ 💤 🆗 🆕 🆙 🔝 🔜 ▶️ ⏸️ ⏹️ 🔁 ➕ ➖ ✖️ ➗ 🟢 🟡 🔴 🔵 🟣 ⚪ ⚫ 🟠",
    ),
  },
];

/**
 * True for one emoji (a reaction). Allows the joiners and variation marks emojis are
 * built from (❤️, 🖐️, 🫶🏽), never letters, digits or plain punctuation.
 */
export function isReactionEmoji(value: string): boolean {
  if (!value || value.length > 16) return false;
  if (!/\p{Extended_Pictographic}/u.test(value)) return false;
  return /^[\p{Extended_Pictographic}\p{Emoji_Component}‍️⃣]+$/u.test(value);
}
