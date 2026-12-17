/**
 * The worked examples of the decisions page (2026-12-13-qr-codes-decisions).
 * Each expected payload was decoded from the code drawn beside the example.
 */
export const QR_EXAMPLES: [name: string, source: string, payload: string][] = [
  [
    'menu',
    `qr See our menu
subtitle Lighthouse Quay Café
link https://lh.example/menu
footnote Scan with your phone camera`,
    'https://lh.example/menu',
  ],
  [
    'call-us',
    `qr Call the café
link tel:+44 20 7946 0123
fill-outline
palette atlas`,
    'tel:+442079460123',
  ],
  [
    'guest-wifi',
    `qr Guest Wi-Fi
subtitle Welcome — make yourself at home
wifi
  network: Lighthouse Guest
  password: kraken;tide42
footnote Point your phone camera at the code
direction-lr
fill-solid`,
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;',
  ],
  [
    'cafe-wifi',
    `qr Free Wi-Fi
subtitle Harbour Café
wifi
  network: Harbour Café Free
  security: none
palette nord`,
    'WIFI:T:nopass;S:Harbour Café Free;;',
  ],
  [
    'office-wifi',
    `qr Meeting rooms
wifi
  network: LQ-Rooms
  password: mooring-line-7
  hidden: yes
no-details
palette tokyo-night dark`,
    'WIFI:T:WPA;S:LQ-Rooms;P:mooring-line-7;H:true;;',
  ],
  [
    'business-card',
    `qr Marin Okafor
subtitle Harbourmaster · Lighthouse Quay Ops
contact
  role: Harbourmaster
  org: Lighthouse Quay Ops
  mobile: +44 7700 900123
  email: marin@lighthouse.example
direction-lr
aspect 85:55`,
    'BEGIN:VCARD\nVERSION:3.0\nN:Okafor;Marin\nFN:Marin Okafor\nORG:Lighthouse Quay Ops\nTITLE:Harbourmaster\nTEL;TYPE=CELL:+447700900123\nEMAIL:marin@lighthouse.example\nEND:VCARD',
  ],
  [
    'babysitter',
    `qr Who to call
subtitle Sam Reyes — evenings
contact
  name: Sam Reyes
  mobile: +44 7700 900456
contact-mecard
fill-outline
palette catppuccin`,
    'MECARD:N:Reyes,Sam;TEL:+447700900456;;',
  ],
  [
    'maya-party',
    `qr Maya's 7th birthday
subtitle Saturday 17 April · 2–5 pm
event
  when: 2027-04-17 14:00 -> 17:00
  where: 12 Willow Lane
  description: Bring a swimsuit and a towel
footnote Scan to put it in your calendar
fill-solid`,
    "BEGIN:VEVENT\nSUMMARY:Maya's 7th birthday\nDTSTART:20270417T140000\nDTEND:20270417T170000\nLOCATION:12 Willow Lane\nDESCRIPTION:Bring a swimsuit and a towel\nEND:VEVENT",
  ],
  [
    'swim-class',
    `qr Thursday swim class
subtitle Thursdays 6:30–7:30 pm, to 25 March
event
  when: 2027-01-14 18:30 -> 19:30
  where: Quay Leisure Centre
  every: week
  until: 2027-03-25
  tz: Europe/London
direction-lr`,
    'BEGIN:VEVENT\nSUMMARY:Thursday swim class\nDTSTART:20270114T183000Z\nDTEND:20270114T193000Z\nRRULE:FREQ=WEEKLY;UNTIL=20270325T183000Z\nLOCATION:Quay Leisure Centre\nEND:VEVENT',
  ],
  [
    'book-club',
    `qr Book club
subtitle Second Sunday of the month, 7 pm
event
  when: 2027-02-14 19:00 -> 21:00
  where: The Snug, Harbour Café
  every: month by weekday
  count: 6
fill-outline
palette nord`,
    'BEGIN:VEVENT\nSUMMARY:Book club\nDTSTART:20270214T190000\nDTEND:20270214T210000\nRRULE:FREQ=MONTHLY;BYDAY=2SU;COUNT=6\nLOCATION:The Snug, Harbour Café\nEND:VEVENT',
  ],
  [
    'where-to-park',
    `qr Where to park
subtitle Quay car park, level 2
place
  at: 50.7952, -1.1068
footnote 2 minutes' walk to the café`,
    'geo:50.7952,-1.1068',
  ],
  [
    'find-the-shop',
    `qr Find the shop
subtitle Lighthouse Quay Chandlery
place
  address: 9 Quay Road, Portsmouth PO1 3AA
maps-google
direction-lr
fill-solid
palette catppuccin`,
    'https://www.google.com/maps/search/?api=1&query=9+Quay+Road%2C+Portsmouth+PO1+3AA',
  ],
  [
    'washing-machine',
    `qr Washing machine
payload Recycling goes out Monday night. Glass every other week — next is 11 Jan.
no-title
footnote Scan me`,
    'Recycling goes out Monday night. Glass every other week — next is 11 Jan.',
  ],
  [
    'pale-theme',
    `qr Guest Wi-Fi
wifi
  network: Lighthouse Guest
  password: kraken;tide42
palette Pale
  light
    bg #ffffff
    text #d6dbe0
    primary #c9d3dd`,
    'WIFI:T:WPA;S:Lighthouse Guest;P:kraken\\;tide42;;',
  ],
];
