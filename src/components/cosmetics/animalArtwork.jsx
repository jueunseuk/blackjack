const RabbitEars = () => <>
    <path d="M32 45C23 36 15 12 24 6 34 0 43 25 44 39M66 39C66 20 72 0 81 5 92 9 84 35 76 45" fill="#fff5f7" />
    <path d="M32 33C29 28 22 11 26 10 31 8 35 22 38 32M72 32C73 21 77 8 81 10 85 12 78 29 76 34" fill="#f2adc5" stroke="none" />
</>;
const RabbitDetails = () => <><path d="M40 66Q54 56 68 66Q66 76 54 76T40 66Z" fill="#fff9f6" stroke="none" /><path d="M50 41q4-3 8 0" stroke="#eac4cc" fill="none" /></>;
const RabbitNose = () => <path d="M50 61Q54 58 58 61Q56 65 54 65T50 61Z" fill="#e89eb8" strokeWidth="1.1" />;
const RabbitPaws = ({ negative }) => <g fill="#fff5f7" strokeWidth="1.5">
    {negative ? <><ellipse cx="33" cy="81" rx="6" ry="5" /><ellipse cx="75" cy="81" rx="6" ry="5" /></>
        : <><path d="M24 73q-5 1 1 7t10-1q1-7-11-6Z" /><path d="M84 73q5 1-1 7t-10-1q-1-7 11-6Z" /></>}
</g>;

const ChickCrest = () => <path d="M45 42Q35 24 43 14Q47 13 51 26 54 10 61 11 67 12 62 29 73 19 77 24 79 30 66 43Z" fill="#ffdb72" />;
const ChickDetails = () => <><path d="M40 69Q55 62 68 69Q65 78 54 78T40 69" fill="#fff1ac" stroke="none" /><path d="M19 63q8-5 14 4m56-4q-8-5-14 4" fill="none" opacity=".56" /></>;
const ChickNose = () => <path d="M46 62Q54 55 62 62 59 70 54 70T46 62Z" fill="#eda057" strokeWidth="1.4" />;
const ChickWings = ({ negative }) => <g fill="#ffd56f" strokeWidth="1.55">
    <path d={negative ? "M30 74q-10 1-6 9 3 5 11-1l5-7q-5-2-10-1Zm48 0q10 1 6 9-3 5-11-1l-5-7q5-2 10-1Z"
        : "M20 69q6-2 15 8-5 5-11 3-6-2-4-11Zm68 0q-6-2-15 8 5 5 11 3 6-2 4-11Z"} />
</g>;

const OtterEars = () => <g fill="#b78b68">
    <circle cx="26" cy="33" r="12" /><circle cx="82" cy="33" r="12" />
    <circle cx="26" cy="33" r="6" fill="#efc5a8" stroke="none" /><circle cx="82" cy="33" r="6" fill="#efc5a8" stroke="none" />
</g>;
const OtterDetails = () => <path d="M34 67C34 57 45 56 54 62 63 56 74 57 74 67 74 76 62 81 54 77 46 81 34 76 34 67Z" fill="#fff0db" stroke="none" />;
const OtterNose = () => <path d="M49 60Q54 58 59 60Q59 64 54 65T49 60Z" fill="#5b3b32" strokeWidth="1" />;
const OtterPaws = ({ negative }) => <g fill="#d8ae8f" strokeWidth="1.5">
    <ellipse cx={negative ? 34 : 44} cy={negative ? 83 : 78} rx="7" ry="5" transform={negative ? undefined : "rotate(25 44 78)"} />
    <ellipse cx={negative ? 74 : 64} cy={negative ? 83 : 78} rx="7" ry="5" transform={negative ? undefined : "rotate(-25 64 78)"} />
</g>;

const PuppyEars = () => <g fill="#d19b6c">
    <path d="M37 27Q23 12 15 30 7 45 14 63 25 76 32 56L37 27Zm34 0Q85 12 93 30 101 45 94 63 83 76 76 56l-5-29Z" />
    <path d="M24 35Q17 44 19 54M84 35Q91 44 89 54" fill="none" stroke="#efd1a6" />
</g>;
const PuppyDetails = () => <><path d="M57 49Q65 42 74 46 83 49 79 59 76 68 67 65 56 64 57 49Z" fill="#d9ae86" stroke="none" />
    <path d="M39 67Q42 58 54 62 66 58 69 67 69 75 54 77 39 75 39 67Z" fill="#fff3dd" stroke="none" /></>;
const PuppyNose = () => <ellipse cx="54" cy="61.5" rx="5" ry="3" fill="#6b4a3a" stroke="none" />;
const PuppyPaws = ({ negative }) => <g fill="#edd0a9" strokeWidth="1.5">
    <ellipse cx={negative ? 35 : 29} cy={negative ? 82 : 77} rx="6" ry="4.7" />
    <ellipse cx={negative ? 73 : 79} cy={negative ? 82 : 77} rx="6" ry="4.7" />
</g>;

const HamsterEars = () => <g fill="#f4ba90">
    <path d="M29 40C15 37 17 18 27 18 37 17 43 29 38 37m41 3c14-3 12-22 2-22-10-1-16 11-11 19" />
    <circle cx="29" cy="27" r="5" fill="#eda4a0" stroke="none" /><circle cx="79" cy="27" r="5" fill="#eda4a0" stroke="none" />
</g>;
const HamsterDetails = () => <path d="M24 65Q26 56 37 58 46 59 54 63 62 59 71 58 82 56 84 65 87 77 71 78 59 77 54 73 49 77 37 78 21 77 24 65Z" fill="#fff0ce" stroke="none" />;
const HamsterNose = () => <ellipse cx="54" cy="62" rx="3.3" ry="2.35" fill="#ad6e67" stroke="none" />;
const HamsterPaws = ({ negative }) => <g fill="#ffe9c6" strokeWidth="1.4">
    <ellipse cx={negative ? 34 : 37} cy={negative ? 82 : 78} rx="5" ry="4.5" />
    <ellipse cx={negative ? 74 : 71} cy={negative ? 82 : 78} rx="5" ry="4.5" />
</g>;

const KittenEars = () => <>
    <path d="M22 47Q17 30 21 15 23 10 29 15L48 35m38 12q5-17 1-32-2-5-8 0L60 35" fill="#dccdf3" />
    <path d="M27 18q-1 9 1 18l13-3Zm54 0q1 9-1 18l-13-3Z" fill="#efb8d3" stroke="none" />
</>;
const KittenDetails = () => <>
    <path d="M49 41l2 6m6-6-2 6" stroke="#b8a0cc" fill="none" />
    <path d="M28 63l-9-3m9 8-8 3m60-8 9-3m-9 8 8 3" stroke="#876a99" strokeWidth="1.45" />
</>;
const KittenNose = () => <path d="M50 61Q54 59 58 61L54 65Z" fill="#d99cb9" strokeWidth="1.1" />;
const KittenPaws = ({ negative }) => negative ? <g fill="#e5d8f5" strokeWidth="1.45">
    <ellipse cx="33" cy="82" rx="6" ry="5" /><ellipse cx="75" cy="82" rx="6" ry="5" />
</g> : <path d="M76 78Q87 86 92 78" fill="none" stroke="#b7a0d2" strokeWidth="3" />;

export const animalArtwork = {
    RABBIT: { coat: "#fff2f4", shade: "#f5c8dc", blush: "#ed9ebc", ink: "#815063",
        Ears: RabbitEars, Details: RabbitDetails, Nose: RabbitNose, Paws: RabbitPaws },
    CHICK: { coat: "#fff0ae", shade: "#f8c966", blush: "#f0aa69", ink: "#9a6337",
        Ears: ChickCrest, Details: ChickDetails, Nose: ChickNose, Paws: ChickWings },
    OTTER: { coat: "#dfbda2", shade: "#b9886a", blush: "#e9a698", ink: "#734d41",
        Ears: OtterEars, Details: OtterDetails, Nose: OtterNose, Paws: OtterPaws },
    PUPPY: { coat: "#ffedcf", shade: "#e3b88b", blush: "#eaa5a1", ink: "#795548",
        Ears: PuppyEars, Details: PuppyDetails, Nose: PuppyNose, Paws: PuppyPaws },
    HAMSTER: { coat: "#ffd6ad", shade: "#efa477", blush: "#ed9c91", ink: "#985a4b",
        Ears: HamsterEars, Details: HamsterDetails, Nose: HamsterNose, Paws: HamsterPaws },
    KITTEN: { coat: "#efe6ff", shade: "#c5b0e6", blush: "#ecb0d4", ink: "#7b608c",
        Ears: KittenEars, Details: KittenDetails, Nose: KittenNose, Paws: KittenPaws }
};
