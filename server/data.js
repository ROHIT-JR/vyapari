// Board layout, rules constants and card decks for Vyapari.
// Economy follows classic Monopoly ratios (x10): start cash 1500 -> 15000.

export const START_CASH = 15000;
export const SALARY = 2000;
export const JAIL_FEE = 500;
export const JAIL_POS = 10;
export const MAX_LEVEL = 5; // 1-4 shops, 5 = tower
export const MAX_PLAYERS = 6;
export const MIN_PLAYERS = 2;
export const MIN_BID_STEP = 100;
export const MORTGAGE_INTEREST = 0.1;

// Rent multiplier by building level (level 0 = bare land).
export const LEVEL_MULT = [1, 5, 15, 45, 80, 125];

// Cost to add one building level, by colour group.
export const HOUSE_COST = { brown: 500, lblue: 500, pink: 1000, orange: 1000, red: 1500, yellow: 1500, green: 2000, blue: 2000 };

export const GROUP_COLORS = {
  brown: '#8d5a3b',
  lblue: '#6ec6f0',
  pink: '#e86fa8',
  orange: '#f29a2e',
  red: '#d94141',
  yellow: '#f2d22e',
  green: '#3fae5a',
  blue: '#2d56c9',
};

const P = (name, group, price, rent) => ({ type: 'property', name, group, price, rent });

export const TILES = [
  { type: 'start', name: 'Start' },
  P('Guwahati', 'brown', 600, 20),
  { type: 'khazana', name: 'Khazana' },
  P('Patna', 'brown', 600, 40),
  { type: 'tax', name: 'Income Tax', amount: 2000 },
  { type: 'rail', name: 'Howrah Station', price: 2000 },
  P('Lucknow', 'lblue', 1000, 60),
  { type: 'chance', name: 'Chance' },
  P('Chandigarh', 'lblue', 1000, 60),
  P('Dehradun', 'lblue', 1200, 80),
  { type: 'jail', name: 'Tihar (Jail)' },
  P('Jaipur', 'pink', 1400, 100),
  { type: 'utility', name: 'Power Grid', price: 1500 },
  P('Udaipur', 'pink', 1400, 100),
  P('Jodhpur', 'pink', 1600, 120),
  { type: 'rail', name: 'Chennai Central', price: 2000 },
  P('Indore', 'orange', 1800, 140),
  { type: 'khazana', name: 'Khazana' },
  P('Bhopal', 'orange', 1800, 140),
  P('Nagpur', 'orange', 2000, 160),
  { type: 'parking', name: 'Chai Break' },
  P('Ahmedabad', 'red', 2200, 180),
  { type: 'chance', name: 'Chance' },
  P('Surat', 'red', 2200, 180),
  P('Vadodara', 'red', 2400, 200),
  { type: 'rail', name: 'New Delhi Station', price: 2000 },
  P('Pune', 'yellow', 2600, 220),
  P('Kolkata', 'yellow', 2600, 220),
  { type: 'utility', name: 'Water Works', price: 1500 },
  P('Hyderabad', 'yellow', 2800, 240),
  { type: 'gotojail', name: 'Go to Jail' },
  P('Kochi', 'green', 3000, 260),
  P('Chennai', 'green', 3000, 260),
  { type: 'khazana', name: 'Khazana' },
  P('Bengaluru', 'green', 3200, 280),
  { type: 'rail', name: 'CST Mumbai', price: 2000 },
  { type: 'chance', name: 'Chance' },
  P('Delhi', 'blue', 3500, 350),
  { type: 'tax', name: 'GST Tax', amount: 1000 },
  P('Mumbai', 'blue', 4000, 500),
];

export const BOARD_SIZE = TILES.length; // 40
export const SIDE = BOARD_SIZE / 4; // 10

export const RAIL_RENT = 250; // doubles per additional station owned
export const UTILITY_MULT = [0, 40, 100]; // x dice total, by utilities owned

// Card effects:
//  cash: +/- amount from bank
//  moveTo: move forward to tile index (collect salary if passing Start)
//  jail: go to jail
//  eachPlayer: +/- amount per other active player (positive = collect)
//  repairs: pay amount per building level owned
export const CHANCE = [
  { text: 'IPL auction win! Collect ₹1500.', cash: 1500 },
  { text: 'GST notice received. Pay ₹800.', cash: -800 },
  { text: 'Take a Vande Bharat to Delhi.', moveTo: 37 },
  { text: 'Advance to Start. Collect salary.', moveTo: 0 },
  { text: 'Monsoon damage. Pay ₹200 per building level.', repairs: 200 },
  { text: 'Caught without a ticket. Go to Jail.', jail: true },
  { text: 'Startup funding round! Collect ₹2500.', cash: 2500 },
  { text: 'Treat everyone to chai & samosa. Pay ₹100 to each player.', eachPlayer: -100 },
  { text: 'Board the Rajdhani to Howrah Station.', moveTo: 5 },
  { text: 'Cricket World Cup bonus! Collect ₹1000.', cash: 1000 },
];

export const KHAZANA = [
  { text: 'Diwali bonus! Collect ₹1200.', cash: 1200 },
  { text: 'Wedding season expenses. Pay ₹1000.', cash: -1000 },
  { text: 'Income tax refund. Collect ₹700.', cash: 700 },
  { text: 'Doctor visit. Pay ₹400.', cash: -400 },
  { text: 'It is your birthday. Collect ₹200 from each player.', eachPlayer: 200 },
  { text: 'Sold old scooter. Collect ₹600.', cash: 600 },
  { text: 'Lost wallet at the mela. Pay ₹500.', cash: -500 },
  { text: 'Go straight to Tihar. Do not collect salary.', jail: true },
  { text: 'Won the lottery! Collect ₹1000.', cash: 1000 },
  { text: 'Festival donation. Pay ₹300.', cash: -300 },
];

export const PLAYER_COLORS = ['#e63946', '#2a9d8f', '#f4a261', '#6a4c93', '#1d7ed8', '#2b9348'];
