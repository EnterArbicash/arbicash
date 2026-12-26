# Example cycles: a simulation

**None of this happened on Robinhood Chain.** These 24 transactions ran on a local copy of the chain, taken at block
147,130,797, through a new Arbicash engine and the real pools as they stood in that block. No explorer shows them.

**The profits are not a forecast.** Before each cycle the script made a gap itself, by pushing one pool with test money.
On the real chain nobody does that for you, and most gaps are smaller than the pool fees. Do not use these figures as
results, on the site or anywhere else.

20 cycles paid. The other 4 were sent the wrong way round on purpose and reverted: the caller spent gas and nothing
else. The script checked every line: the caller and the treasury received exactly what the quote said, 90% and 10%, and
the engine held nothing afterwards.

Amounts are in USDG. The caller owned no tokens before the first cycle.

| # | stock | pools, buy then sell | borrowed | result of the cycle | caller got | fee | gas | |
|---|---|---|---|---|---|---|---|---|
| 1 | NVDA | 0.05% then 1% | $500.0000 | $0.9898 | $0.8908 | $0.0990 | 316,230 | paid |
| 2 | TSLA | 0.05% then 1% | $250.0000 | $0.6868 | $0.6181 | $0.0687 | 278,887 | paid |
| 3 | GOOGL | 0.05% then 0.3% | $250.0000 | $7.1783 | $6.4605 | $0.7178 | 360,415 | paid |
| 4 | SPCX | 0.05% then 0.3% | $1000.0000 | $1.2230 | $1.1007 | $0.1223 | 314,885 | paid |
| 5 | AAPL | 0.05% then 1% | $100.0000 | $8.5657 | $7.7091 | $0.8566 | 384,630 | paid |
| 6 | NVDA | 1% then 0.05% | $500.0000 | -$11.9112 | $0.0000 | $0.0000 | 272,517 | reverted |
| 7 | TSLA | 0.05% then 1% | $250.0000 | $0.3195 | $0.2875 | $0.0319 | 284,814 | paid |
| 8 | GOOGL | 0.05% then 0.3% | $250.0000 | $6.6192 | $5.9573 | $0.6619 | 360,401 | paid |
| 9 | SPCX | 0.05% then 0.3% | $1000.0000 | $0.6732 | $0.6059 | $0.0673 | 284,709 | paid |
| 10 | AAPL | 0.05% then 1% | $250.0000 | $117.4828 | $105.7345 | $11.7483 | 445,978 | paid |
| 11 | NVDA | 0.05% then 1% | $500.0000 | $0.8721 | $0.7849 | $0.0872 | 277,170 | paid |
| 12 | TSLA | 1% then 0.05% | $100.0000 | -$2.2651 | $0.0000 | $0.0000 | 274,171 | reverted |
| 13 | GOOGL | 0.05% then 0.3% | $250.0000 | $6.1037 | $5.4933 | $0.6104 | 359,437 | paid |
| 14 | SPCX | 0.05% then 0.3% | $500.0000 | $0.1437 | $0.1293 | $0.0144 | 278,836 | paid |
| 15 | AAPL | 0.05% then 1% | $250.0000 | $17.2828 | $15.5546 | $1.7283 | 407,487 | paid |
| 16 | NVDA | 0.05% then 1% | $250.0000 | $0.2610 | $0.2349 | $0.0261 | 277,198 | paid |
| 17 | TSLA | 0.05% then 1% | $250.0000 | $0.3041 | $0.2737 | $0.0304 | 276,961 | paid |
| 18 | GOOGL | 0.3% then 0.05% | $250.0000 | -$21.8719 | $0.0000 | $0.0000 | 301,337 | reverted |
| 19 | SPCX | 0.05% then 0.3% | $250.0000 | $0.0368 | $0.0331 | $0.0037 | 276,046 | paid |
| 20 | AAPL | 0.05% then 1% | $100.0000 | $8.2869 | $7.4582 | $0.8287 | 384,599 | paid |
| 21 | NVDA | 0.05% then 1% | $250.0000 | $0.2318 | $0.2087 | $0.0232 | 312,164 | paid |
| 22 | TSLA | 0.05% then 1% | $100.0000 | $0.0613 | $0.0551 | $0.0061 | 284,741 | paid |
| 23 | GOOGL | 0.05% then 0.3% | $500.0000 | $25.5627 | $23.0064 | $2.5563 | 430,789 | paid |
| 24 | SPCX | 0.3% then 0.05% | $250.0000 | -$1.8087 | $0.0000 | $0.0000 | 259,687 | reverted |

Run it again with `node script/examples.mjs`. The pools move, so the figures will differ.
