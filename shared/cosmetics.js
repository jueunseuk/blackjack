export const DEFAULT_CARD_STYLE = "DEFAULT";
export const CARD_STYLE_SLOTS = {
    HEART: { label: "하트", suit: "♥", rank: "A" },
    DIAMOND: { label: "다이아", suit: "♦", rank: "7" },
    SPADE: { label: "스페이드", suit: "♠", rank: "8" },
    CLUB: { label: "클로버", suit: "♣", rank: "K" },
    NEGATIVE: { label: "마이너스", suit: "♠", rank: "-3" }
};
export const STYLE_SLOTS = Object.keys(CARD_STYLE_SLOTS);
export const DEFAULT_CARD_STYLES = Object.freeze(Object.fromEntries(STYLE_SLOTS.map((slot) => [slot, DEFAULT_CARD_STYLE])));
export const animalCollection = { id: "BABY_ANIMAL", name: "아기 동물 컬렉션", englishName: "Baby Animal Collection" };
const animal = (id, order, name, englishName, description, accent) => ({
    id, order, name, englishName, description, accent, type: "ANIMAL_CARD_STYLE", collectionId: animalCollection.id,
    price: 1, permanent: true, purchasable: true, supportedStyles: STYLE_SLOTS
});
export const ANIMALS = Object.fromEntries([
    animal("RABBIT", 1, "아기 토끼", "Baby Rabbit", "분홍 귀를 쫑긋 세우고 살짝 웃어요.", "#ed9fb9"),
    animal("CHICK", 2, "병아리", "Baby Chick", "버터빛 솜털과 앙증맞은 주황 부리.", "#e9bd55"),
    animal("OTTER", 3, "아기 수달", "Baby Otter", "작은 앞발을 꼭 모은 밀크 브라운 수달.", "#ba8e6c"),
    animal("PUPPY", 4, "강아지", "Baby Puppy", "양쪽 눈에서 늘어진 귀까지 따뜻한 노란색이 이어지는 카바숑.", "#f3cc78"),
    animal("HAMSTER", 5, "아기 햄스터", "Baby Hamster", "복숭아빛 볼주머니에 간식을 한가득.", "#edaa7e"),
    animal("KITTEN", 6, "아기 고양이", "Baby Kitten", "라벤더색 삼각 귀와 보드라운 수염.", "#b7a0db")
].map((item) => [item.id, item]));

const suitSlots = Object.fromEntries(STYLE_SLOTS.filter((slot) => slot !== "NEGATIVE").map((slot) => [CARD_STYLE_SLOTS[slot].suit, slot]));
export const cardStyleSlot = (card) => card.isHidden ? undefined : card.rank?.startsWith("-") ? "NEGATIVE" : suitSlots[card.suit];
