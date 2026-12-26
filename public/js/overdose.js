/* Red "too much" card for medicine pages. No dose numbers on purpose: the safe amount
   depends on the product, age, weight and health. Have a pharmacist review this wording. */
(function () {
  var WATER_SOLUBLE_VIT = /vitamin\s*b12|cyanocobalamin|methylcobalamin|folic acid|vitamin\s*b6|thiamine|riboflavin|biotin/;
  var RULES = [
    [/paracetamol|acetaminophen|dolo\b/, "Too much paracetamol can seriously damage the liver, often with no symptoms at first. Many cold and flu medicines also contain it, so never take two together."],
    [/ibuprofen|aspirin|acetylsalicylic|naproxen|diclofenac|mefenamic|nimesulide|nsaid|bismuth subsalicylate/, "Too much can cause stomach bleeding and kidney damage. Do not take two anti-inflammatory painkillers together unless a doctor tells you to."],
    [/tramadol|opioid|buprenorphine/, "Too much can slow or stop breathing. The risk is higher with alcohol, sleep medicines or other sedating medicines."],
    [/insulin|glimepiride|gliclazide|glipizide|sulfonylurea/, "Too much can drop blood sugar dangerously low: shaking, sweating, confusion or fainting. This needs urgent treatment."],
    [/amlodipine|nifedipine|labetalol|bisoprolol|telmisartan|losartan|prazosin|tamsulosin|furosemide|hydrochlorothiazide|spironolactone|blood pressure/, "Too much can cause very low blood pressure, fainting, a slow or irregular heartbeat or salt imbalance."],
    [/iron|ferrous/, "Iron overdose can be very dangerous, especially for children, even if they seem well at first. Keep it locked away."],
    [/sertraline|escitalopram|mirtazapine|pramipexole|levodopa|gabapentin|melatonin|sleep aid/, "Too much can cause severe drowsiness, confusion, agitation or heart rhythm problems. Do not mix with alcohol or add medicines without advice."],
    [/diphenhydramine|chlorpheniramine|dimenhydrinate|doxylamine|meclizine|cetirizine|antihistamine|dextromethorphan/, "Too much can cause heavy drowsiness, confusion, fits or heartbeat problems, especially in children."],
    [/pseudoephedrine|phenylephrine|salbutamol/, "Too much can raise heart rate and blood pressure and cause shaking or restlessness."],
    [/colchicine|digoxin|lithium|methotrexate|warfarin/, "There is very little room between a helpful and a harmful amount. Even a small extra amount can be dangerous."],
    [/antibiotic/, "Do not double a dose or take extra to get better faster. Too much can cause harm and more side effects."],
    [/vitamin|mineral|zinc|calcium|magnesium/, "Vitamins and minerals, including those in antacids, can also harm in high amounts. Check other products so you do not take the same thing twice."]
  ];
  var TOPICAL = /\b(gel|cream|ointment|lotion|balm|shampoo|drops|spray|mouthwash|powder|spot-on|paste)\b/i;
  window.overdoseCard = function (name, m) {
    var key = (name + " " + (m.ingredient || "") + " " + (m.actives || []).join(" ") + " " + (m.purpose || "")).toLowerCase();
    var vet = /\(vet\)|veterinar|\bpets?\b|\bdogs?\b|\bcats?\b/.test(key);
    var isWaterSolubleVit = WATER_SOLUBLE_VIT.test(key) && !/iron|ferrous|vitamin\s*[adek]\b/.test(key);
    var msgs;
    if (TOPICAL.test(name)) {
      msgs = ["Use only as directed and only where the label says. Do not swallow it, and avoid using more or over larger areas than advised."];
    } else if (isWaterSolubleVit) {
      msgs = ["This is a water-soluble vitamin and serious toxicity is rare, as excess is usually passed in urine. Still, do not exceed the label dose without medical advice."];
    } else {
      msgs = RULES.filter(function (r) { return r[0].test(key); }).map(function (r) { return r[1]; });
    }
    if (!msgs.length) msgs = ["Do not take more, or more often, than the label or your prescriber says."];
    var help = vet
      ? "If an animal had too much, call a vet straight away. Never give pets human medicines without veterinary advice."
      : isWaterSolubleVit
        ? "If you took much more than directed or feel unwell, speak with a doctor or pharmacist."
        : "If someone may have had too much, get medical help or call emergency services (112 in India) straight away, even if they feel fine.";
    return '<div class="box redflag od-card" role="note"><h3>⚠️ ' + (isWaterSolubleVit ? "Stick to the recommended dose" : "Too much can be harmful") + "</h3>" +
      msgs.map(function (t) { return "<p>" + t + "</p>"; }).join("") + "<p><b>" + help + "</b></p></div>";
  };
})();
