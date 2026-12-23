/* Everything personal to this site. app.js and style.css are shared.
   Answers are stored as checksums so view-source doesn't spoil them. To change one,
   open the site, run hashAnswer("new answer") in the browser console and paste the result.
   For the base64 values, run btoa("text") in the console. */
const CONFIG = {
  name: 'Grace',
  nickname: 'Grace', // shown on the box lid and the final screen
  themeColor: '#1f5a32',
  puzzleImage: 'assets/face.png',
  puzzleLookalikes: [2, 5], // tiles that look identical, counted from 0 (left to right, top to bottom)
  puzzleGap: 2, // the tile left out while playing, counted the same way

  riddle: {
    prompt: 'Her name is Teddy and she\'s always ready, word - ________',
    answers: ['2ez8qkat012', '77ypwm7jrv'],
    shown: ['U2h1ZmZsZQ==', 'Q2FuIHlvdSBzaHVmZmxlPw=='], // base64, shown once they get it right
  },

  pigLatin: {
    phrase: 'Enbayway Inksthayway Eshayway Unnyfayway',
    answers: ['cjopcqo6ez'],
    shown: ['QmVuIHRoaW5rcyBoZeKAmXMgZnVubnk='], // base64, shown once they get it right
  },

  unknowable: {
    question: 'How many running miles has Ben logged on Strava without telling you?',
    answers: ['uvqa3at41j', 'u47rxdfjki', '2gbggujxcvs'],
    reveal: 'MA==', // base64, shown after three wrong guesses or the right answer
  },

  finalUrl: 'aHR0cHM6Ly9ncmFjZW1taWxsZXIuY29t', // base64

  // An extra screen after the last one. All base64 of UTF-8 text. btoa() fails on curly
  // quotes, so in the console run: btoa(String.fromCharCode(...new TextEncoder().encode("text")))
  extra: {
    open: 'T0ssIEnigJl2ZSBsb29rZWQgYXJvdW5k',
    title: 'T25lIG1vcmUgdGhpbmcu',
    text: 'RXZlcnkgY29hY2ggc2hvdWxkIGtub3cgd2hhdCBpdOKAmXMgbGlrZSB0byBiZSBhIGNsaWVudC4gWW91ciBmaXJzdCB3b3Jrb3V0IGlzIHdhaXRpbmcu',
    button: 'R28gdG8gbXkgd29ya291dA==',
    url: 'aHR0cHM6Ly9ncmFjZW1taWxsZXIuY29tL3RyYWluL2NsaWVudC8/ZGVtbw==',
    note: 'WW91ciBlbWFpbCBpcyBhbHJlYWR5IGZpbGxlZCBpbi4gV2XigJlsbCBzZW5kIHlvdSBhIGNvZGUu',
  },
};
