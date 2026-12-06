// The pools a desk can farm: Ekubo pools on Starknet mainnet with no extension.
// Keys were read from Ekubo's public API; fee is the raw 0.128 fixed-point fee, ts the tick spacing.
// baseIs1: the token shown as the "base" price is token1 (true) or token0 (false).
const LOGO = 'https://imagedelivery.net/0xPAQaDtnQhBs8IzYRIlNg/';
const T = {
  USDC:   { sym: 'USDC',   dec: 6,  addr: '0x033068f6539f8e6e6b131e6b2b814e6c34a5224bc66947c47dab9dfee93b35fb', logo: LOGO + 'e5aaa970-a998-47e8-bd43-4a3b56b87200/logo' },
  STRK:   { sym: 'STRK',   dec: 18, addr: '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d', logo: LOGO + '1b126320-367c-48ed-cf5a-ba7580e49600/logo' },
  ETH:    { sym: 'ETH',    dec: 18, addr: '0x049d36570d4e46f48e99674bd3fcc84644ddd6b96f7c741b1562b82f9e004dc7', logo: LOGO + 'e07829b7-0382-4e03-7ecd-a478c5aa9f00/logo' },
  wstETH: { sym: 'wstETH', dec: 18, addr: '0x0057912720381af14b0e5c87aa4718ed5e527eab60b3801ebf702ab09139e38b', logo: LOGO + 'dbbcbdea-1a92-437d-3701-4a5ee129d000/logo' },
  xSTRK:  { sym: 'xSTRK',  dec: 18, addr: '0x028d709c875c0ceac3dce7065bec5328186dc89fe254527084d1689910954b0a', logo: LOGO + 'c1f44170-c1b0-4531-3d3b-5f0bacfe1300/logo' },
  USDT:   { sym: 'USDT',   dec: 6,  addr: '0x068f5c6a61780768455de69077e07e89787839bf8166decfbf92b645209c0fb8', logo: LOGO + 'c8a721d1-07c3-46e4-ab4e-523977c30b00/logo' },
  EKUBO:  { sym: 'EKUBO',  dec: 18, addr: '0x075afe6402ad5a5c20dd25e10ec3b3986acaa647b77e4ae24b0cbc9a54a27a87', logo: LOGO + '634d9c36-2f0b-4781-93e6-72d701b5af00/logo' },
  WBTC:   { sym: 'WBTC',   dec: 8,  addr: '0x03fe2b97c1fd336e750087d68b9b867997fd64a2661ff3ca5a7c771641e8e7ac', logo: LOGO + '7dcb2db2-a7a7-44af-660b-8262e057a100/logo' },
};
const F005 = '170141183460469235273462165868118016', F03 = '1020847100762815411640772995208708096',
  F001 = '34028236692093847977029636859101184', F1 = '3402823669209384634633746074317682115';

export const POOLS = [
  { id: 'usdc-strk', tag: 'Volatile',  t0: T.USDC,   t1: T.STRK, baseIs1: true,  fee: F005, feePct: 0.05, ts: 1000, pid: '452541489462215696295207863741055373104110857137882899018744832013953688748' },
  { id: 'usdc-eth', tag: 'Blue chip',   t0: T.USDC,   t1: T.ETH,  baseIs1: true,  fee: F005, feePct: 0.05, ts: 1000, pid: '37215149368127060350091376746490619466696766773975985030075920488987336690677' },
  { id: 'strk-eth', tag: 'Volatile',   t0: T.STRK,   t1: T.ETH,  baseIs1: true,  fee: F03,  feePct: 0.3,  ts: 5982, pid: '41051620193800206378620514164098215672301960406137642226886642311738671743790' },
  { id: 'usdc-ekubo', tag: 'DEX token', t0: T.USDC,   t1: T.EKUBO, baseIs1: true, fee: F1,   feePct: 1,    ts: 9950, pid: '76117913457499109632342158074968177185674019374671109270067509473342025875331' },
  { id: 'wsteth-eth', tag: 'Liquid staking', t0: T.wstETH, t1: T.ETH,  baseIs1: false, fee: F001, feePct: 0.01, ts: 200,  pid: '52437145684526490695101747440354862896039273645123666601233168354024294876471' },
  { id: 'xstrk-strk', tag: 'Liquid staking', t0: T.xSTRK,  t1: T.STRK, baseIs1: false, fee: F001, feePct: 0.01, ts: 200,  pid: '25074087747575870708322687530789447758129641475677071732071928595936703628627' },
  { id: 'usdc-usdt', tag: 'Stable',  t0: T.USDC,   t1: T.USDT, baseIs1: true,  fee: F001, feePct: 0.01, ts: 200,  pid: '90611080206497034039707958144576295395444713361977555831293942921265432335999' },
  { id: 'usdc-wbtc', tag: 'Blue chip',  t0: T.USDC,   t1: T.WBTC, baseIs1: true,  fee: F005, feePct: 0.05, ts: 1000, pid: '63086650114249961325998656393778863323259208708174968453828094370134748508923' },
];
export const POOL = Object.fromEntries(POOLS.map(p => [p.id, p]));
export const TOKENS = T;
