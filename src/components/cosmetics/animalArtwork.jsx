// The head, markings and limbs share a local 108 × 110 drawing space.
const Rabbit = ({ fur, reaction }) => <>
    <path fill={fur} d="M35 37C31 29 21 12 25 6C27 2 32 5 36 11C42 20 44 27 45 32Q52 30 60 32C62 23 65 7 71 4C78 0 81 9 78 18C76 25 72 31 71 35C81 39 84 49 86 56C90 60 91 66 85 71C79 79 65 80 54 79C42 81 26 78 21 70C17 65 19 59 22 55C24 45 27 40 35 37Z" />
    <g data-idle="ears"><g key={reaction} data-part="ears" stroke="none" fill="#efb3ae">
        <path d="M40 33C37 27 26 12 28 9C30 6 39 19 42 30Q43 34 40 33Z" />
        <path d="M65 32C66 23 69 10 73 8C78 5 75 18 72 24L68 32Q66 35 65 32Z" />
        <path fill="#f9d5c8" d="M68 28Q72 12 74 12Q75 17 70 27Z" />
        <path fill="none" stroke="#fffaf0" strokeWidth="1.4" d="M26 10q0 4 2 8m44-12q3-2 4 1" />
    </g></g>
    <path fill="#fffaf1" stroke="none" d="M20 64C25 61 33 63 38 65C44 67 46 61 53 62C61 61 65 67 71 65Q82 61 87 64C86 75 72 78 55 78C37 80 23 75 20 68Z" />
    <path d="M44 38q3-4 5-3m1 2q2-3 4-3" fill="none" stroke="#ddc5af" />
</>;

const Chick = ({ fur, reaction }) => <>
    <path fill={fur} d="M19 61C19 46 29 34 43 31Q51 26 62 31C76 32 87 44 89 57Q91 60 90 65L87 64C88 75 75 82 57 83C37 85 22 79 19 71Q16 68 16 64L20 65Z" />
    <g key={reaction} data-part="crest">
        <path fill="#ffe49c" d="M42 34C40 30 33 28 35 24C37 20 45 23 49 27C49 22 46 18 43 17C40 13 47 11 52 14C58 17 59 22 59 26C61 23 65 21 68 23C72 27 65 32 61 33" />
        <path fill="none" stroke="#edc079" d="M48 17q6 3 7 9m10-1-4 4" />
    </g>
    <path fill="#fff2c8" stroke="none" d="M25 67C36 72 41 64 49 66Q55 69 62 65C70 63 76 67 85 63C87 75 72 81 56 81C40 83 27 78 25 67Z" />
    <path fill="none" stroke="#e9bf76" d="M25 48l2-3m52 0 2 3m-43 26q2 2 4 1" />
</>;

const Otter = ({ fur }) => <>
    <path fill="#c69c82" d="M24 46C14 45 13 35 19 31C26 27 33 31 34 37m39 0c5-9 13-9 17-3c4 7-1 13-8 13" />
    <path fill="#a37969" stroke="none" d="M20 36q5-6 10 2l-5 5q-7 0-5-7m61 3q4-7 8-3q3 4-3 8Z" />
    <path fill={fur} d="M17 58C18 52 21 49 23 44C29 31 43 27 57 28C73 27 82 34 86 46C88 52 94 55 93 62C93 71 83 77 72 78C60 84 44 84 33 78C21 76 13 69 17 58Z" />
    <path fill="#f7dfbf" stroke="none" d="M18 62C25 66 29 61 35 58C43 54 48 54 54 57C61 53 67 54 73 58C80 62 85 63 92 59C94 68 83 75 71 77Q55 86 36 78C27 76 19 71 18 66Z" />
    <path fill="#fff1d6" stroke="none" d="M32 64C33 58 44 54 53 59C60 55 71 54 76 62C79 69 67 73 57 67C50 73 34 73 32 66Z" />
    <g fill="none" stroke="#997b67" strokeWidth="1.15"><path d="M35 64q-9-4-17-3m16 6q-9-1-15 3m54-6q9-4 18-3m-17 6q9-1 15 2" /></g>
    <path d="m38 62 .1.1m3 3 .1.1m28-3 .1.1m-3 3 .1.1" stroke="#bc9a80" strokeWidth="1.75" />
    <path fill="none" stroke="#b49580" d="M44 34q3-2 5-2m1 1 3-2" />
</>;

const PuppyPatch = ({ reaction }) => <>
    <path data-part="patch" fill="#f3cc78" stroke="none" d="M44 34C39 29 30 26 23 31C16 33 13 39 11 46C9 51 6 58 8 64C8 71 14 75 20 73C27 73 31 65 32 60C36 63 43 65 48 61C52 58 51 52 49 47C47 42 48 38 44 34Z" />
    <g data-idle="ears"><g key={reaction} data-part="floppy-ear">
        <path d="M26 31C17 32 13 39 11 46C8 54 5 60 8 66C9 72 15 75 21 72Q28 69 30 58" fill="none" stroke="#9e7653" />
        <path d="M12 58C13 52 17 42 21 39C19 46 14 57 16 61Q18 64 22 57C22 64 18 70 15 68Q10 67 12 58Z" stroke="none" fill="#e9b867" />
        <path d="M16 48q2-6 5-8" fill="none" stroke="#ffe39f" strokeWidth="1.8" />
    </g></g>
</>;
const Puppy = ({ fur, reaction }) => <>
    <path fill={fur} d="M20 54C18 42 28 29 41 29C43 28 47 25 49 26Q51 27 49 29C53 25 58 24 60 27C72 26 83 34 87 45C89 52 87 58 89 63L87 63C89 74 74 80 60 80C41 83 25 78 20 70Q16 66 18 60L20 61Z" />
    <PuppyPatch reaction={reaction} /><g transform="translate(108 0) scale(-1 1)"><PuppyPatch reaction={reaction} /></g>
    <path fill="#fffcf5" stroke="none" d="M32 66C33 61 42 59 47 60C51 57 57 57 62 60C73 58 81 65 76 71C70 78 59 77 54 75C45 79 32 75 32 66Z" />
    <path d="M47 33q2-3 4-3m2 1 3-2" fill="none" stroke="#e0cbb1" />
</>;

const Hamster = ({ fur, reaction }) => <>
    <path fill="#e7ac8c" d="M24 45C15 42 16 27 23 24C32 19 39 29 39 36m30-1c1-9 8-14 15-11c8 4 7 16 0 21" />
    <path fill="#efc1af" stroke="none" d="M22 35c-2-9 10-11 12 0l-6 5q-5 1-6-5m52 0c2-10 13-9 12-1q-1 7-8 7Z" />
    <path fill={fur} d="M26 46C29 32 40 26 53 27C70 25 81 34 84 46C85 51 89 52 92 57C101 69 90 82 76 83C68 84 61 83 55 83C45 84 40 86 30 83C16 82 9 73 12 63C14 55 23 52 26 46Z" />
    <path fill="#fff0d7" stroke="none" d="M14 66C16 59 23 55 30 56C37 57 38 63 45 63Q55 58 62 63C70 63 76 54 83 56C93 57 98 71 87 78C78 85 63 81 55 82C43 81 32 85 21 79Q12 75 14 66Z" />
    <path fill="#d69d78" stroke="none" d="M42 30q5-2 8-2q0 7-3 10q-1-5-5-8m11-2 7 .2q-1 5-4 8Z" />
    <g key={reaction} data-part="pouches" stroke="#d9ae91" fill="none"><path d="M17 68q-1 5 4 8m64 0q5-3 6-8" /></g>
</>;

const Kitten = ({ fur, reaction }) => <>
    <path fill={fur} d="M20 48C18 41 17 24 19 18C22 12 31 19 42 29Q53 26 65 29C72 23 80 16 85 16C90 16 89 29 88 38L86 49Q89 55 88 60Q94 57 91 63L88 67Q92 66 90 69C85 79 68 83 55 82C39 83 25 79 20 72Q14 69 18 67Q14 64 15 60Q16 59 19 61Q17 54 20 48Z" />
    <g key={reaction} data-part="ears" fill="#e9b9cb" stroke="none"><path d="M23 23C24 18 34 26 38 31Q30 33 24 39Q22 31 23 23Zm60-1q3-2 2 5l-2 11q-5-5-12-7Z" />
        <path fill="#f6d5db" d="M25 26q5 1 8 5l-7 4Zm57-1-2 9-5-3Z" /></g>
    <path fill="#f8f1f4" stroke="none" d="M19 64C30 68 37 60 43 62C48 59 52 60 54 62C63 57 68 62 73 64Q82 68 88 63C87 75 70 81 55 81C41 82 23 76 19 64Z" />
    <path fill="#b9a7c6" stroke="none" d="M42 31q3-1 7-1q.3 4 2 7q-6-1-9-6Zm10-2h7q0 5-3.6 9q-.2-5-3.4-9Zm11 1 5 1q-2 4-7 6q2-4 2-7Z" />
    <g key={reaction && `whiskers:${reaction}`} data-part="whiskers" fill="none" stroke="#978198" strokeWidth="1.2"><path d="M30 62q-7-3-15-2m15 5q-8 0-13 3m60-6q8-3 15-2m-15 5q8 0 13 3" /></g>
</>;

export const animalArtwork = {
    RABBIT: { Head: Rabbit, light: "#fffcf1", coat: "#f8e9d9", shade: "#e4c7bb", outline: "#a78077", blush: "#efb2b2", eye: "#543c37", nose: "#d99496",
        eyes: [40, 54, 68, 54], eyeSize: [4.2, 5], cheek: [31, 62, 8, 4], mouth: "M48 65q3 4 6 0q3 4 6 0", paw: "M33 77c-5 0-7 5-4 10c2 4 8 5 10 1c2-4-1-10-6-11Z" },
    CHICK: { Head: Chick, light: "#fff4bd", coat: "#ffe39c", shade: "#f1c67d", outline: "#b58b5b", blush: "#f2b294", eye: "#58402f",
        eyes: [40, 53, 69, 52], eyeSize: [4.1, 4.8], cheek: [30, 61, 8, 4], paw: "M26 72c-7-2-8 5-3 11c4 6 14 7 18 2c1-3-4-5-8-8Z" },
    OTTER: { Head: Otter, light: "#e8caad", coat: "#d4af92", shade: "#b98e77", outline: "#876856", blush: "#dfa999", eye: "#49372e", nose: "#66463b",
        eyes: [39, 52, 69, 52], eyeSize: [3.8, 4.4], cheek: [29, 60, 6, 3.2], mouth: "M45 65q3 6 9 1q5 4 10-2", paw: "M36 77c-5-2-9 1-8 5c1 5 7 9 12 8c5-2 3-9-4-13Z" },
    PUPPY: { Head: Puppy, light: "#fffcf3", coat: "#faf0de", shade: "#e8d0b8", outline: "#9b8070", blush: "#edb7aa", eye: "#302a28", nose: "#50413c",
        eyes: [41, 55, 67, 55], eyeSize: [4.5, 4.9], cheek: [34, 63, 6, 3], mouth: "M47 67q3 4 7-1q4 4 8 0", paw: "M33 77c-5-1-9 2-7 7q0 6 5 6c4 3 10 0 9-5q-1-6-7-8Z" },
    HAMSTER: { Head: Hamster, light: "#ffe6c5", coat: "#f5c298", shade: "#dea684", outline: "#ae8069", blush: "#f0b1a0", eye: "#55392f", nose: "#c58b85",
        eyes: [42, 52, 66, 52], eyeSize: [4, 4.8], cheek: [26, 66, 10, 5.2], mouth: "M50 64q3 3 4 0q2 3 5 0", paw: "M37 78c-4-1-7 2-6 6c1 5 5 7 9 6c4-2 3-8-3-12Z" },
    KITTEN: { Head: Kitten, light: "#f4eaf2", coat: "#ddcde3", shade: "#c0aaca", outline: "#928095", blush: "#e8b6c2", eye: "#493c49", nose: "#c28b9e",
        eyes: [39, 53, 69, 52.5], eyeSize: [4.5, 4.5], cheek: [31, 62, 7.5, 3.5], mouth: "M47 65q3 5 7 0q5 4 8-1", paw: "M34 76c-5-2-9 2-8 7c1 6 6 9 11 7c4-2 3-10-3-14Z" }
};
