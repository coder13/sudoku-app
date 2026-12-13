use super::{ExampleSeed, seed};
use crate::variant::AlternativeCage as AlternativeCageSpec;
use crate::{
    AmbiguousLine, AmbiguousLineInterpretation, ClueDirection, ConditionalNeighborAlternative,
    Diagonal, KillerCage, LetteredQuadruple, MarkedPairs, Parity as CellParity,
    PillDigitSource, PuzzleRule, VariantPosition, VariantPuzzle, VariantTechnique, parse_givens,
};

// Published SudokuWiki Pattern Overlay Jigsaw example, shape 14. The packed
// position already crossed out 7 in r9c5, so the exercise restores it.
pub(super) fn pattern_overlay_jigsaw() -> VariantPosition {
    let givens = parse_givens(
        "090000000006000030059000810500010003010600070700060000001000356000000100000000020",
    )
    .unwrap();
    let puzzle = VariantPuzzle::jigsaw(
        givens,
        [
            [0, 9, 10, 19, 20, 29, 30, 39, 40],
            [1, 2, 3, 4, 5, 11, 12, 13, 21],
            [6, 7, 14, 15, 22, 23, 31, 32, 41],
            [8, 16, 17, 24, 25, 26, 33, 34, 42],
            [18, 27, 28, 36, 37, 38, 45, 46, 54],
            [35, 43, 44, 51, 52, 53, 61, 62, 71],
            [47, 48, 55, 56, 57, 63, 64, 65, 72],
            [49, 50, 59, 60, 69, 70, 78, 79, 80],
            [58, 66, 67, 68, 73, 74, 75, 76, 77],
        ]
        .map(|cells| cells.to_vec())
        .into(),
    );
    let entries = parse_givens(
        "000001000100000000600000000000000000000000000030000001000000000060000000000106000",
    )
    .unwrap();
    let mut eliminations = [0; crate::CELLS];
    for (cell, mask) in [
        (4, 4),
        (6, 18),
        (14, 64),
        (15, 18),
        (22, 4),
        (40, 2),
        (41, 256),
        (42, 256),
        (50, 16),
        (63, 256),
        (65, 16),
        (66, 256),
        (67, 4),
        (68, 404),
        (72, 256),
        (74, 80),
        (76, 16),
    ] {
        eliminations[cell] = mask;
    }
    VariantPosition {
        puzzle,
        entries,
        eliminations,
        shades: [0; 81],
        doubler_marks: [0; 81],
    }
}

// Three stages with extra givens from the published Palindrome 14 grid.
// The second replaces each mirrored pair with an equivalent Clone group.
fn matching_digit_seed(givens: &'static str, cell: usize, digit: u8, clone: bool) -> ExampleSeed {
    let paths: [&[usize]; 3] = [
        &[
            35, 34, 44, 53, 43, 52, 60, 61, 62, 71, 79, 80, 70, 69, 68, 59, 58, 49, 48, 39, 30, 40,
            41, 42, 33, 32, 31, 22, 23, 24, 15, 6, 7, 17, 16,
        ],
        &[
            72, 63, 73, 74, 75, 76, 77, 67, 57, 56, 47, 55, 46, 36, 27, 37, 38,
        ],
        &[21, 12, 4, 3, 11, 19, 20, 28, 29],
    ];
    let matching = paths.map(|cells| {
        if clone {
            let groups = cells
                .iter()
                .zip(cells.iter().rev())
                .take(cells.len() / 2)
                .map(|(&left, &right)| vec![left, right])
                .collect();
            PuzzleRule::Clone { groups }
        } else {
            PuzzleRule::Palindrome {
                cells: cells.to_vec(),
                segments: None,
            }
        }
    });
    let mut example = seed(givens, cell, digit, matching);
    example.rules.extend([
        PuzzleRule::Inequality {
            less: 50,
            greater: 49,
        },
        PuzzleRule::Inequality {
            less: 52,
            greater: 51,
        },
        PuzzleRule::Inequality {
            less: 34,
            greater: 25,
        },
        PuzzleRule::Inequality {
            less: 13,
            greater: 4,
        },
        PuzzleRule::Inequality {
            less: 30,
            greater: 31,
        },
        PuzzleRule::Inequality {
            less: 11,
            greater: 2,
        },
        PuzzleRule::Inequality {
            less: 19,
            greater: 18,
        },
        PuzzleRule::Kropki {
            consecutive: positive_pairs([[23, 14], [80, 71], [38, 29], [64, 55], [43, 34]]),
            ratio_two: MarkedPairs::default(),
        },
    ]);
    example.removals = &[
        (2, 1),
        (3, 256),
        (4, 1),
        (11, 256),
        (13, 256),
        (15, 256),
        (17, 256),
        (18, 1),
        (19, 256),
        (20, 1),
        (24, 256),
        (25, 3),
        (30, 256),
        (31, 1),
        (34, 256),
        (43, 256),
        (49, 1),
        (50, 256),
        (51, 1),
        (52, 256),
        (62, 1),
        (68, 256),
    ];
    example
}

// Three candidate positions from the published Palindrome 14 walkthrough.
fn matching_layout_seed(
    givens: &'static str,
    cell: usize,
    digit: u8,
    clone: bool,
    removals: &'static [(usize, u16)],
) -> ExampleSeed {
    let mut example = matching_digit_seed(givens, cell, digit, clone);
    example.removals = removals;
    example
}

// Promoted givens and checked removals from three stages of Between the Dots.
fn linked_clue_seed(
    givens: &'static str,
    cell: usize,
    digit: u8,
    removals: &'static [(usize, u16)],
) -> ExampleSeed {
    let lines: [&[usize]; 12] = [
        &[10, 19, 28, 37, 46, 55, 64, 65, 66, 67, 68, 69, 70],
        &[29, 38, 47, 56, 57, 58, 59],
        &[73, 74, 75, 76, 77],
        &[63, 54, 45, 36, 27],
        &[20, 21, 22, 23, 24, 33, 42, 51, 60],
        &[3, 4, 5, 6, 7],
        &[15, 16, 17, 26, 35, 44],
        &[40, 39, 30, 31, 32, 41, 50, 49, 48],
        &[78, 79, 80, 71],
        &[34, 43, 52, 61],
        &[13, 12, 11, 2],
        &[1, 0, 9, 18],
    ];
    let mut example = seed(
        givens,
        cell,
        digit,
        lines.map(|cells| PuzzleRule::Between {
            cells: cells.to_vec(),
        }),
    );
    example.rules.push(PuzzleRule::Kropki {
        consecutive: MarkedPairs::default(),
        ratio_two: positive_pairs([
            [53, 62],
            [42, 41],
            [36, 37],
            [46, 47],
            [56, 65],
            [58, 49],
            [31, 22],
            [21, 12],
            [14, 5],
            [8, 17],
            [57, 66],
        ]),
    });
    example.removals = removals;
    example
}

// The three positions retain the source geometry from Coach puzzle BSms.
fn renban_group_seed(givens: &'static str, cell: usize, digit: u8) -> ExampleSeed {
    let lines: [&[usize]; 9] = [
        &[42, 52, 62, 70],
        &[15, 23, 33, 43],
        &[16, 6, 14, 22],
        &[11, 21, 31, 39],
        &[30, 38, 48, 58],
        &[67, 57, 47, 55],
        &[79, 69, 59, 51],
        &[54, 46, 36],
        &[74, 66, 76],
    ];
    seed(
        givens,
        cell,
        digit,
        lines.map(|cells| PuzzleRule::Renban {
            cells: cells.to_vec(),
            segments: None,
            ignored_cells: None,
        }),
    )
}

fn cage(sum: u16, cells: &[usize]) -> KillerCage {
    KillerCage {
        cells: cells.to_vec(),
        sum,
        ignored_cells: None,
    }
}

fn white_dot_seed(givens: &'static str, pair: [usize; 2], cell: usize, digit: u8) -> ExampleSeed {
    seed(
        givens,
        cell,
        digit,
        [PuzzleRule::Kropki {
            consecutive: positive_pairs([pair]),
            ratio_two: MarkedPairs::default(),
        }],
    )
}

fn positive_pairs<const N: usize>(pairs: [[usize; 2]; N]) -> MarkedPairs {
    MarkedPairs {
        pairs: pairs.into(),
        negative: false,
    }
}

fn entropic_order_practice(givens: &'static str, cell: usize, digit: u8) -> ExampleSeed {
    seed(
        givens,
        cell,
        digit,
        [
            PuzzleRule::Entropic {
                cells: vec![
                    59, 51, 52, 44, 35, 26, 17, 25, 24, 23, 31, 21, 20, 19, 9, 18, 27, 36, 46, 47,
                    57,
                ],
            },
            PuzzleRule::Entropic {
                cells: vec![34, 33, 41],
            },
            PuzzleRule::Entropic {
                cells: vec![28, 29, 39],
            },
            PuzzleRule::Entropic {
                cells: vec![45, 55, 56, 66, 76, 68, 60, 61, 53],
            },
            PuzzleRule::Xv {
                five: positive_pairs([[67, 58], [38, 29], [42, 33]]),
                ten: positive_pairs([
                    [49, 40],
                    [24, 15],
                    [20, 11],
                    [65, 64],
                    [70, 69],
                    [8, 7],
                    [1, 0],
                ]),
            },
            PuzzleRule::Kropki {
                ratio_two: MarkedPairs::default(),
                consecutive: positive_pairs([[52, 43], [37, 28], [42, 41]]),
            },
        ],
    )
}

// The paths come from the three lines crossing box 9 of Coach puzzle FaxQ.
fn region_sum_house_seed(
    givens: &'static str,
    cell: usize,
    digit: u8,
    include_first: bool,
) -> ExampleSeed {
    let lines: [&[usize]; 3] = [
        &[20, 30, 40, 50, 60, 70, 80],
        &[78, 79, 69, 59, 58],
        &[62, 71, 61, 51, 42, 43],
    ];
    let mut example = seed(
        givens,
        cell,
        digit,
        lines.map(|cells| PuzzleRule::RegionSum {
            cells: cells.to_vec(),
            group_by_region: false,
            segments: None,
        }),
    );
    if !include_first {
        example.rules.remove(0);
    }
    example
}

// Authored and seeded variant exercises. Each suggested action
// is verified against the current detector and the unique completion.
pub(super) fn examples(technique: VariantTechnique) -> [ExampleSeed; 3] {
    use VariantTechnique::*;
    match technique {
        ArrowHouseSupport => [
            arrow_house_seed(
                "000000000000000000000000000000000000000000000000000000000000000000000000000000000",
                66,
                3,
                [
                    &[80, 79, 78, 77, 67, 66],
                    &[51, 50, 40, 48, 56, 55],
                    &[24, 23, 22, 21, 11],
                    &[1, 9, 10, 18, 28],
                    &[25, 33, 34, 35],
                    &[53, 62, 52, 60],
                    &[29, 38, 37, 36],
                    &[16, 6, 7, 8],
                    &[73, 63, 64],
                    &[13, 5, 15],
                ],
            ),
            arrow_house_seed(
                "000000006000000000000000000000000000000000000000000000000000000000000000000000000",
                28,
                4,
                [
                    &[74, 65, 55, 45, 37, 28],
                    &[7, 15, 23, 32, 42, 43],
                    &[21, 12, 11, 19, 20],
                    &[59, 49, 58, 67],
                    &[69, 61, 70, 80],
                    &[44, 34, 26, 17],
                    &[56, 47, 48],
                    &[14, 5, 6],
                    &[54, 63, 72],
                    &[18, 10, 0],
                    &[71, 62, 53],
                    &[4, 3, 2],
                ],
            ),
            arrow_house_seed(
                "800000000000000000000000000000000000000000000000000000000000000000000000000000000",
                41,
                5,
                [
                    &[47, 57, 49, 41, 42, 50],
                    &[46, 38, 29, 20, 12, 13],
                    &[17, 25, 24, 23],
                    &[3, 2, 1, 10],
                    &[69, 68, 67, 66],
                    &[45, 54, 63, 72],
                    &[71, 61, 53, 62],
                    &[33, 34, 44],
                    &[18, 28, 37],
                    &[77, 78, 79],
                    &[16, 6, 15],
                    &[32, 22, 14],
                ],
            ),
        ],
        ConsecutiveRun => [
            seed(
                "209105307003068050805320609914530876307006025026780431732604090650291003490073560",
                10,
                4,
                [PuzzleRule::ConsecutiveRun {
                    cells: vec![10, 18, 27],
                    color: None,
                    from_bulb: false,
                }],
            ),
            seed(
                "209140087170960204845327619914032800007400925506789401732654198650291743491870560",
                14,
                5,
                [PuzzleRule::ConsecutiveRun {
                    cells: vec![13, 23, 14],
                    color: None,
                    from_bulb: false,
                }],
            ),
            seed(
                "209045387173068200005327600900532876387406925500789031732050100608091743490803562",
                29,
                1,
                [PuzzleRule::ConsecutiveRun {
                    cells: vec![21, 29, 20],
                    color: None,
                    from_bulb: false,
                }],
            ),
        ],
        InsideGrid => {
            let rows: Vec<Vec<usize>> = (0..5)
                .map(|row| (0..5).map(|column| 4 + 8 * row + 10 * column).collect())
                .collect();
            [
                seed(
                    "794608205518902764236745981823176549459823176167459328981367452345281697672594813",
                    4,
                    3,
                    [PuzzleRule::InsideGrid { rows: rows.clone() }],
                ),
                seed(
                    "794618235018930764236740981823176549459823176167459328981367452345281697672594813",
                    14,
                    5,
                    [PuzzleRule::InsideGrid { rows: rows.clone() }],
                ),
                seed(
                    "794618235518932764236745981823176549459023176167059320981367452345281697672594813",
                    48,
                    8,
                    [PuzzleRule::InsideGrid { rows }],
                ),
            ]
        }
        DistinctCells => [
            seed(
                "534678912002195348198342567859761423426853791713924856901537284287419635345286179",
                10,
                6,
                [PuzzleRule::DistinctCells {
                    cells: vec![3, 10],
                    color: None,
                }],
            ),
            seed(
                "534678912672195348198342567809761403426853791713924806961537284287419635345286179",
                34,
                5,
                [PuzzleRule::DistinctCells {
                    cells: vec![0, 34, 1],
                    color: None,
                }],
            ),
            seed(
                "534678912672195348198342567859761423426853791713924856961537284280419630340286179",
                65,
                5,
                [PuzzleRule::DistinctCells {
                    cells: vec![0, 65, 1, 2],
                    color: None,
                }],
            ),
        ],
        DigitOrder => [
            seed(
                "060042003830106050520837009380064192072018536190250704607089425948620370250471068",
                3,
                9,
                [PuzzleRule::DigitOrder {
                    cells: (0..9).rev().collect(),
                    digits: vec![4, 5, 6],
                }],
            ),
            seed(
                "004006257521837649769042803385064192470918536096253704617009025948625370050071008",
                21,
                1,
                [PuzzleRule::DigitOrder {
                    cells: (18..27).rev().collect(),
                    digits: vec![4, 5, 6],
                }],
            ),
            seed(
                "804106050700540803520807640380764102002018006090053784010009425948025301203070008",
                11,
                6,
                [PuzzleRule::DigitOrder {
                    cells: (9..18).rev().collect(),
                    digits: vec![4, 5, 6],
                }],
            ),
        ],
        LetteredQuadruples => {
            let rules = || {
                let clues = [
                    (9, "AOUG"),
                    (12, "IVGE"),
                    (15, "NEO"),
                    (16, "EVO"),
                    (27, "EVO"),
                    (31, "AEOR"),
                    (39, "NAI"),
                    (43, "IUN"),
                    (54, "AGE"),
                    (57, "NRU"),
                    (61, "VEUR"),
                ]
                .into_iter()
                .map(|(top_left, letters)| LetteredQuadruple {
                    top_left,
                    letters: letters.into(),
                })
                .collect();
                [
                    PuzzleRule::LetteredQuadruples { clues },
                    PuzzleRule::ExtraHouse {
                        cells: vec![1, 14, 28, 40, 49, 48, 50, 43, 2],
                    },
                    PuzzleRule::Palindrome {
                        cells: vec![19, 29, 39, 48],
                        segments: None,
                    },
                    PuzzleRule::Palindrome {
                        cells: vec![2, 12, 22],
                        segments: None,
                    },
                ]
            };
            [
                seed(
                    "015468370687239154430751862761895243523146987894372516356917428142683795078524631",
                    0,
                    9,
                    rules(),
                ),
                seed(
                    "215468379687239150439751862761895200523146987894372516356917428142683795978524631",
                    35,
                    4,
                    rules(),
                ),
                seed(
                    "215468379687239154439751862761895243523146987894372506356907408142683795978524630",
                    61,
                    1,
                    rules(),
                ),
            ]
        }
        MatchingLayoutForcing => [
            matching_layout_seed(
                "000000000000000000000000000000000000000000000000000000000000000000000000000000000",
                50,
                1,
                false,
                &[
                    (0, 257),
                    (2, 1),
                    (3, 384),
                    (4, 1),
                    (7, 257),
                    (8, 3),
                    (11, 256),
                    (12, 257),
                    (13, 256),
                    (14, 1),
                    (15, 257),
                    (17, 256),
                    (18, 257),
                    (19, 384),
                    (20, 1),
                    (22, 256),
                    (23, 1),
                    (24, 257),
                    (25, 3),
                    (27, 257),
                    (28, 257),
                    (30, 256),
                    (31, 1),
                    (32, 257),
                    (34, 256),
                    (40, 256),
                    (42, 259),
                    (43, 257),
                    (44, 257),
                    (46, 257),
                    (47, 384),
                    (49, 1),
                    (50, 256),
                    (51, 3),
                    (52, 257),
                    (54, 256),
                    (56, 257),
                    (57, 1),
                    (60, 1),
                    (61, 256),
                    (62, 1),
                    (64, 1),
                    (65, 256),
                    (67, 257),
                    (68, 256),
                    (69, 256),
                    (71, 257),
                    (73, 257),
                    (75, 257),
                    (77, 384),
                    (80, 259),
                ],
            ),
            matching_layout_seed(
                "400000000000000000000000000000000000000000000000000000000000000000000000000000000",
                1,
                9,
                false,
                &[
                    (0, 387),
                    (2, 3),
                    (3, 448),
                    (4, 1),
                    (5, 128),
                    (6, 256),
                    (7, 257),
                    (8, 263),
                    (9, 259),
                    (11, 256),
                    (12, 385),
                    (13, 384),
                    (14, 3),
                    (15, 387),
                    (17, 257),
                    (18, 385),
                    (19, 448),
                    (20, 1),
                    (21, 259),
                    (22, 256),
                    (23, 259),
                    (24, 259),
                    (25, 7),
                    (27, 259),
                    (28, 385),
                    (29, 259),
                    (30, 256),
                    (31, 3),
                    (32, 387),
                    (34, 257),
                    (38, 3),
                    (40, 384),
                    (41, 259),
                    (42, 391),
                    (43, 387),
                    (44, 257),
                    (46, 387),
                    (47, 448),
                    (48, 128),
                    (49, 259),
                    (50, 385),
                    (51, 7),
                    (52, 259),
                    (53, 256),
                    (54, 384),
                    (55, 259),
                    (56, 385),
                    (57, 257),
                    (58, 128),
                    (60, 259),
                    (61, 256),
                    (62, 3),
                    (64, 3),
                    (65, 384),
                    (66, 3),
                    (67, 385),
                    (68, 256),
                    (69, 384),
                    (70, 259),
                    (71, 387),
                    (72, 3),
                    (73, 259),
                    (75, 387),
                    (76, 259),
                    (77, 448),
                    (78, 1),
                    (80, 391),
                ],
            ),
            matching_layout_seed(
                "050000000000000000000000000000000000000000000000000000000000000000000000000000000",
                25,
                8,
                true,
                &[
                    (0, 387),
                    (1, 256),
                    (2, 3),
                    (3, 448),
                    (4, 1),
                    (5, 128),
                    (6, 256),
                    (7, 257),
                    (8, 263),
                    (9, 259),
                    (11, 256),
                    (12, 385),
                    (13, 384),
                    (14, 3),
                    (15, 387),
                    (17, 257),
                    (18, 385),
                    (19, 448),
                    (20, 1),
                    (21, 259),
                    (22, 256),
                    (23, 259),
                    (24, 259),
                    (25, 7),
                    (27, 259),
                    (28, 385),
                    (29, 259),
                    (30, 256),
                    (31, 3),
                    (32, 387),
                    (34, 257),
                    (38, 3),
                    (40, 384),
                    (41, 259),
                    (42, 391),
                    (43, 387),
                    (44, 257),
                    (46, 387),
                    (47, 448),
                    (48, 128),
                    (49, 259),
                    (50, 385),
                    (51, 7),
                    (52, 259),
                    (53, 256),
                    (54, 384),
                    (55, 259),
                    (56, 385),
                    (57, 257),
                    (58, 128),
                    (60, 259),
                    (61, 256),
                    (62, 3),
                    (64, 3),
                    (65, 384),
                    (66, 3),
                    (67, 385),
                    (68, 256),
                    (69, 384),
                    (70, 259),
                    (71, 387),
                    (72, 3),
                    (73, 259),
                    (75, 387),
                    (76, 259),
                    (77, 448),
                    (78, 1),
                    (80, 391),
                ],
            ),
        ],
        MatchingDigitContradiction => [
            matching_digit_seed(
                "400070100010400070000000009006100000000000000000004000000000003000040000000000000",
                7,
                6,
                false,
            ),
            matching_digit_seed(
                "000070006010409000307010000000000020005720400000004000200000000000000000000000000",
                3,
                5,
                true,
            ),
            matching_digit_seed(
                "400000006610009000007018009006000020090000000730000050004500000003000000000000000",
                7,
                3,
                false,
            ),
        ],
        LinkedClueContradiction => [
            linked_clue_seed(
                "090100080080090100001000090109000000000010009000900001000001902900000018010009000",
                78,
                6,
                &[
                    (0, 258),
                    (2, 480),
                    (4, 431),
                    (5, 465),
                    (6, 421),
                    (8, 344),
                    (9, 3),
                    (11, 3),
                    (12, 339),
                    (14, 336),
                    (16, 293),
                    (17, 345),
                    (18, 64),
                    (19, 385),
                    (21, 345),
                    (22, 345),
                    (23, 431),
                    (24, 293),
                    (26, 293),
                    (28, 385),
                    (30, 393),
                    (31, 467),
                    (32, 257),
                    (33, 257),
                    (35, 293),
                    (36, 337),
                    (37, 465),
                    (38, 257),
                    (39, 393),
                    (41, 337),
                    (42, 337),
                    (43, 323),
                    (45, 257),
                    (46, 465),
                    (47, 337),
                    (49, 465),
                    (50, 257),
                    (51, 257),
                    (52, 323),
                    (54, 257),
                    (55, 385),
                    (56, 337),
                    (57, 337),
                    (58, 337),
                    (61, 256),
                    (64, 385),
                    (65, 465),
                    (66, 465),
                    (67, 393),
                    (68, 385),
                    (69, 385),
                    (74, 257),
                    (75, 265),
                    (76, 265),
                    (78, 64),
                    (79, 261),
                    (80, 293),
                ],
            ),
            linked_clue_seed(
                "090100080085090100001000090109000000000010059000900001000001902900000018010009000",
                9,
                6,
                &[
                    (0, 274),
                    (2, 496),
                    (4, 431),
                    (5, 465),
                    (6, 421),
                    (8, 344),
                    (9, 3),
                    (12, 339),
                    (14, 336),
                    (16, 293),
                    (17, 345),
                    (18, 80),
                    (19, 401),
                    (21, 345),
                    (22, 345),
                    (23, 431),
                    (24, 293),
                    (26, 293),
                    (28, 385),
                    (30, 393),
                    (31, 467),
                    (32, 257),
                    (33, 257),
                    (35, 293),
                    (36, 337),
                    (37, 465),
                    (38, 257),
                    (39, 393),
                    (41, 337),
                    (42, 337),
                    (45, 265),
                    (46, 465),
                    (47, 337),
                    (49, 473),
                    (50, 265),
                    (51, 265),
                    (52, 323),
                    (54, 257),
                    (55, 385),
                    (56, 337),
                    (57, 337),
                    (58, 465),
                    (61, 256),
                    (64, 401),
                    (65, 465),
                    (66, 465),
                    (67, 393),
                    (68, 393),
                    (69, 385),
                    (72, 80),
                    (74, 273),
                    (75, 265),
                    (76, 281),
                    (78, 96),
                    (79, 261),
                    (80, 293),
                ],
            ),
            linked_clue_seed(
                "090100080085090100001000090109000800000010059000900001000001902900000018010009000",
                39,
                3,
                &[
                    (0, 274),
                    (2, 496),
                    (4, 431),
                    (5, 465),
                    (6, 421),
                    (8, 344),
                    (9, 35),
                    (12, 339),
                    (14, 336),
                    (16, 293),
                    (17, 345),
                    (18, 112),
                    (19, 401),
                    (21, 345),
                    (22, 345),
                    (23, 431),
                    (24, 293),
                    (26, 293),
                    (28, 385),
                    (30, 393),
                    (31, 467),
                    (32, 257),
                    (35, 293),
                    (36, 337),
                    (37, 465),
                    (38, 257),
                    (39, 393),
                    (41, 337),
                    (42, 337),
                    (45, 265),
                    (46, 465),
                    (47, 337),
                    (49, 473),
                    (50, 265),
                    (51, 265),
                    (52, 323),
                    (54, 257),
                    (55, 385),
                    (56, 337),
                    (57, 337),
                    (58, 465),
                    (61, 264),
                    (64, 401),
                    (65, 465),
                    (66, 465),
                    (67, 393),
                    (68, 393),
                    (69, 385),
                    (72, 80),
                    (74, 273),
                    (75, 265),
                    (76, 281),
                    (78, 96),
                    (79, 261),
                    (80, 293),
                ],
            ),
        ],
        GroupOrderElimination => [
            seed(
                "307010048410000000000704000000048600630071050000000380903000007000507830070103200",
                19,
                6,
                [
                    PuzzleRule::AdjacentTotal {
                        cells: [46, 37],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [22, 31],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [2, 3],
                        sum: 13,
                    },
                    PuzzleRule::Modular {
                        cells: vec![1, 10, 19, 28, 27],
                    },
                    PuzzleRule::Modular {
                        cells: vec![14, 15, 16, 25, 34, 43],
                    },
                ],
            ),
            seed(
                "350600000010000723000000060020008079030901000009200080003000500000000804000003290",
                22,
                2,
                [
                    PuzzleRule::AdjacentTotal {
                        cells: [27, 36],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [22, 31],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [23, 22],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [72, 63],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [62, 71],
                        sum: 11,
                    },
                    PuzzleRule::Modular {
                        cells: vec![37, 46, 55, 56, 57, 48],
                    },
                    PuzzleRule::Modular {
                        cells: vec![29, 30, 31, 32],
                    },
                ],
            ),
            seed(
                "000090507050006000000050000500060204000000000000000605000040000000900806000027000",
                17,
                1,
                [
                    PuzzleRule::Entropic {
                        cells: vec![
                            59, 51, 52, 44, 35, 26, 17, 25, 24, 23, 31, 21, 20, 19, 9, 18, 27, 36,
                            46, 47, 57,
                        ],
                    },
                    PuzzleRule::Kropki {
                        consecutive: positive_pairs([[52, 43]]),
                        ratio_two: MarkedPairs::default(),
                    },
                    PuzzleRule::Xv {
                        five: positive_pairs([[38, 29]]),
                        ten: positive_pairs([[24, 15], [8, 7]]),
                    },
                ],
            ),
        ],
        GroupOrderContradiction => [
            seed(
                "003007041000400056000106000000604500600000004004009068000045007006000400400061000",
                10,
                7,
                [
                    PuzzleRule::Entropic {
                        cells: vec![
                            40, 39, 38, 37, 46, 55, 64, 65, 66, 57, 58, 67, 68, 69, 70, 61, 52, 43,
                            42, 33, 34, 25, 16, 15, 14, 23, 22, 13, 12, 11, 10, 19, 28, 29, 30, 31,
                            40,
                        ],
                    },
                    PuzzleRule::Kropki {
                        ratio_two: positive_pairs([
                            [32, 41],
                            [48, 49],
                            [27, 36],
                            [35, 44],
                            [21, 20],
                            [47, 56],
                            [51, 60],
                        ]),
                        consecutive: positive_pairs([[24, 23], [41, 50], [45, 36], [80, 79]]),
                    },
                ],
            ),
            entropic_order_practice(
                "086000500000006042301000000003108200002004001810009005600000009037005020090627003",
                28,
                4,
            ),
            entropic_order_practice(
                "080001530059300040000000900000100200960070000000000075000800710430000000000607000",
                29,
                4,
            ),
        ],
        GroupLineHouseSupport => [
            seed(
                "000950040010003000002100709301004002000030000004019300000300007130002005475001023",
                28,
                5,
                [PuzzleRule::Entropic {
                    cells: vec![
                        40, 39, 38, 37, 46, 55, 64, 65, 66, 57, 58, 67, 68, 69, 70, 61, 52, 43, 42,
                        33, 34, 25, 16, 15, 14, 23, 22, 13, 12, 11, 10, 19, 28, 29, 30, 31, 40,
                    ],
                }],
            ),
            seed(
                "086400537059306102000000000003000200000504380810209005625003010407915800008020400",
                28,
                4,
                [PuzzleRule::Entropic {
                    cells: vec![
                        59, 51, 52, 44, 35, 26, 17, 25, 24, 23, 31, 21, 20, 19, 9, 18, 27, 36, 46,
                        47, 57,
                    ],
                }],
            ),
            seed(
                "357002008406000000090000065125040070008001002040065000000000007001500000500103000",
                60,
                1,
                [PuzzleRule::Modular {
                    cells: vec![52, 61, 70, 69, 68, 67, 66],
                }],
            ),
        ],
        Quadruple => [
            seed(
                "403591602260008109000006030009207308034015700070080090720030915501070080340050060",
                47,
                5,
                [PuzzleRule::Quadruple {
                    top_left: 47,
                    digits: vec![2, 4, 6, 8],
                }],
            ),
            seed(
                "403001672260340109900020000100067008034900726602000090000004905590670483040050067",
                19,
                5,
                [PuzzleRule::Quadruple {
                    top_left: 19,
                    digits: vec![1, 5],
                }],
            ),
            seed(
                "403501002007348100000006004109007308804005720670483000026030910501600083300000207",
                21,
                2,
                [PuzzleRule::Quadruple {
                    top_left: 21,
                    digits: vec![2, 2, 6],
                }],
            ),
        ],
        Parity => [
            seed(
                "041000700000104200587062100078603000023057609900281004300700025792000000005029060",
                80,
                8,
                [PuzzleRule::Parity {
                    cells: vec![80],
                    parity: CellParity::Odd,
                }],
            ),
            seed(
                "000370000002000005805400639000080026000000007010200080027008001406090003001000860",
                16,
                1,
                [PuzzleRule::Parity {
                    cells: vec![16],
                    parity: CellParity::Even,
                }],
            ),
            seed(
                "890104072020800014000005900100050030080603149000000007210009700057280000340000000",
                61,
                5,
                [PuzzleRule::Parity {
                    cells: vec![61],
                    parity: CellParity::Even,
                }],
            ),
        ],
        DigitRestriction => [
            seed(
                "041000700000104200587062100078603000023057609900281004300700025792000000005029060",
                0,
                6,
                [
                    PuzzleRule::DigitRestriction {
                        cells: vec![0],
                        digits: vec![1, 2, 3],
                        shape: super::super::DigitRestrictionShape::Circle,
                    },
                    PuzzleRule::Parity {
                        cells: vec![80],
                        parity: CellParity::Odd,
                    },
                ],
            ),
            seed(
                "000370000002000005805400639000080026000000007010200080027008001406090003001000860",
                0,
                1,
                [
                    PuzzleRule::DigitRestriction {
                        cells: vec![0],
                        digits: vec![4, 5, 6, 7],
                        shape: super::super::DigitRestrictionShape::Cross,
                    },
                    PuzzleRule::Parity {
                        cells: vec![16],
                        parity: CellParity::Even,
                    },
                ],
            ),
            seed(
                "890104072020800014000005900100050030080603149000000007210009700057280000340000000",
                13,
                3,
                [
                    PuzzleRule::DigitRestriction {
                        cells: vec![13],
                        digits: vec![8, 9],
                        shape: super::super::DigitRestrictionShape::Square,
                    },
                    PuzzleRule::Parity {
                        cells: vec![61],
                        parity: CellParity::Even,
                    },
                ],
            ),
        ],
        CountingCircles => [
            seed(
                "129345678578006349346789152783004965962853417415967283234571896697438521851692734",
                13,
                1,
                [PuzzleRule::CountingCircles { cells: vec![0, 13, 26] }],
            ),
            seed(
                "291345678348067590567089340875613429914852736623974185132496857456728913789531264",
                17,
                1,
                [PuzzleRule::CountingCircles { cells: vec![2, 17, 41] }],
            ),
            seed(
                "345267891600589347789134256473692185500873469896415723134958672257346918968721534",
                37,
                1,
                [PuzzleRule::CountingCircles { cells: vec![8, 37, 63] }],
            ),
        ],
        ConditionalNeighbor => [
            seed(
                "234715689158639247697248351376124895489356172512007463943561728861972534725403916",
                49,
                8,
                [PuzzleRule::ConditionalNeighbor {
                    trigger_digit: 5,
                    alternatives: vec![
                        ConditionalNeighborAlternative {
                            row_offset: -1,
                            column_offset: 0,
                            digit: 1,
                        },
                        ConditionalNeighborAlternative {
                            row_offset: 1,
                            column_offset: 0,
                            digit: 9,
                        },
                    ],
                }],
            ),
            seed(
                "234715689158639247697248351376124895489356172512897463043561720061972534725483916",
                54,
                8,
                [PuzzleRule::ConditionalNeighbor {
                    trigger_digit: 5,
                    alternatives: vec![
                        ConditionalNeighborAlternative {
                            row_offset: -1,
                            column_offset: 0,
                            digit: 1,
                        },
                        ConditionalNeighborAlternative {
                            row_offset: 1,
                            column_offset: 0,
                            digit: 9,
                        },
                    ],
                }],
            ),
            seed(
                "234715689158639247697248351376124895489356172512097463943561728061072534725403916",
                66,
                8,
                [PuzzleRule::ConditionalNeighbor {
                    trigger_digit: 5,
                    alternatives: vec![
                        ConditionalNeighborAlternative {
                            row_offset: -1,
                            column_offset: 0,
                            digit: 1,
                        },
                        ConditionalNeighborAlternative {
                            row_offset: 1,
                            column_offset: 0,
                            digit: 9,
                        },
                    ],
                }],
            ),
        ],
        AntiKing => [
            seed(
                "065000170908710063000269000609502310530001700007040090000300040400186937700050020",
                3,
                8,
                [PuzzleRule::AntiKing {}],
            ),
            seed(
                "401600500800003700359020080210890030043267005580000200605970000700300000000040300",
                12,
                1,
                [PuzzleRule::AntiKing {}],
            ),
            seed(
                "050010900200007630790030000400500000680000750507360004000000510830001009105490002",
                5,
                6,
                [PuzzleRule::AntiKing {}],
            ),
        ],
        AntiKnight => [
            seed(
                "400501006638007120012036940020000674096470800700010000100064009060000018007103060",
                13,
                9,
                [PuzzleRule::AntiKnight {}],
            ),
            seed(
                "600104790400090050200070108100000406060000070700068310500080004906000500047020931",
                10,
                1,
                [PuzzleRule::AntiKnight {}],
            ),
            seed(
                "500080960000000005040530020270008090050006840801740000426000510398005000000400600",
                13,
                9,
                [PuzzleRule::AntiKnight {}],
            ),
        ],
        KnightPairRelations => [
            seed(
                "534678912672195348198342567859760420426850790713924856961537284287419635345286179",
                32,
                3,
                [PuzzleRule::KnightPairRelations {
                    pairs: vec![[32, 43]],
                }],
            ),
            seed(
                "534678912672195348198342567859760420426850790713924856961537284287419635345286179",
                35,
                1,
                [PuzzleRule::KnightPairRelations {
                    pairs: vec![[35, 42]],
                }],
            ),
            seed(
                "534678912672195348198342567859761423426853791713924856961037280287019630345286179",
                66,
                5,
                [PuzzleRule::KnightPairRelations {
                    pairs: vec![[66, 49]],
                }],
            ),
        ],
        NonConsecutive => [
            seed(
                "038520000502000410940137050690002580004000037007000102719080000000701849480200300",
                12,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "000000007794800010310000050030040002079280006800010070005360049947020300000974800",
                0,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "080000009100685700072900006724106000050470630300000000800501400001004003047000100",
                10,
                9,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
        ],
        NonConsecutiveLockedPair => [
            seed(
                "038520000502000410940137050690002580004000037007000102719080000000701849480200300",
                6,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "000000007794800010310000050030040002079280006800010070005360049947020300000974800",
                0,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "080000009100685700072900006724106000050470630300000000800501400001004003047000100",
                38,
                9,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
        ],
        NonConsecutiveLockedTriple => [
            seed(
                "038520000502000410940137050690002580004000037007000102719080000000701849480200300",
                49,
                5,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "000000007794800010310000050030040002079280006800010070005360049947020300000974800",
                14,
                3,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "080000009100685700072900006724106000050470630300000000800501400001004003047000100",
                4,
                1,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
        ],
        NonConsecutiveBivalue => [
            seed(
                "038520000502000410940137050690002580004000037007000102719080000000701849480200300",
                29,
                3,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "000000007794800010310000050030040002079280006800010070005360049947020300000974800",
                33,
                9,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "080000009100685700072900006724106000050470630300000000800501400001004003047000100",
                47,
                8,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
        ],
        NonConsecutiveTrivalue => [
            seed(
                "000000007794800010310000050030040002079280006800010070005360049947020300000974800",
                21,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "500000007794800010310000050030040002079280006800010070005360049947020300000974800",
                29,
                6,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
            seed(
                "000000007794800010316000050030040002079280006800010070005360049947020300000974800",
                73,
                2,
                [PuzzleRule::NonConsecutive { except: vec![] }],
            ),
        ],
        Clone => [
            seed(
                "802001005000002170500709300901020750000308916630000824140070680090810507008000030",
                11,
                3,
                [PuzzleRule::Clone {
                    groups: vec![vec![75, 11]],
                }],
            ),
            seed(
                "648297010000000427520000096006801900030000004014000700000500040280070059065009200",
                21,
                1,
                [PuzzleRule::Clone {
                    groups: vec![vec![1, 44, 21]],
                }],
            ),
            seed(
                "000080040500702398000043000903000000182006037070308020308021000056070000000000285",
                6,
                1,
                [PuzzleRule::Clone {
                    groups: vec![vec![67, 6, 20, 32]],
                }],
            ),
        ],
        Inequality => [
            seed(
                "000000100060400302027081900276003405095000820834502060003070200002136000709045600",
                53,
                1,
                [PuzzleRule::Inequality {
                    less: 44,
                    greater: 53,
                }],
            ),
            seed(
                "000000080680002903250081040805300607000500001700008500006000059008165000021094308",
                52,
                9,
                [PuzzleRule::Inequality {
                    less: 52,
                    greater: 61,
                }],
            ),
            seed(
                "030004001509802400700006052000000000300000100072495603057210000400000019900043005",
                65,
                8,
                [PuzzleRule::Inequality {
                    less: 65,
                    greater: 66,
                }],
            ),
        ],
        Palindrome => [
            seed(
                "831900206690000870200068300003295100000084603020100009050001062000009400040003500",
                60,
                7,
                [PuzzleRule::Palindrome {
                    cells: vec![53, 52, 60],
                    segments: None,
                }],
            ),
            seed(
                "900000001060902840005400030031004090678000000500028370300000405002080903850009012",
                57,
                1,
                [PuzzleRule::Palindrome {
                    cells: vec![49, 48, 58, 57],
                    segments: None,
                }],
            ),
            seed(
                "001009023029000007836000100010006000000004060600108705000080006000013078583060204",
                12,
                3,
                [PuzzleRule::Palindrome {
                    cells: vec![12, 21, 31, 40, 50],
                    segments: None,
                }],
            ),
        ],
        Thermometer => [
            seed(
                "001502370060003900382690005090300082608900001005078069209460003400000010003700094",
                23,
                1,
                [PuzzleRule::Thermometer {
                    cells: vec![33, 32, 23],
                }],
            ),
            seed(
                "002000567048050000007010000801607350004108970600005002006090020300072000000501080",
                28,
                2,
                [PuzzleRule::Thermometer {
                    cells: vec![31, 30, 20, 28],
                }],
            ),
            seed(
                "500000910002104350914030000300786000006002500000040806000279100051460000070050000",
                61,
                3,
                [
                    PuzzleRule::Thermometer {
                        cells: vec![78, 79, 69, 61, 70],
                    },
                    PuzzleRule::Parity {
                        cells: vec![70],
                        parity: CellParity::Odd,
                    },
                ],
            ),
        ],
        BulblessThermometer => [
            seed(
                "001502370060003900382690005090300082608900001005078069209460003400000010003700094",
                32,
                1,
                [PuzzleRule::BulblessThermometer {
                    cells: vec![33, 32, 23],
                }],
            ),
            seed(
                "002000567048050000007010000801607350004108970600005002006090020300072000000501080",
                28,
                2,
                [PuzzleRule::BulblessThermometer {
                    cells: vec![31, 30, 20, 28],
                }],
            ),
            seed(
                "500000910002104350914030000300786000006002500000040806000279100051460000070050000",
                61,
                3,
                [PuzzleRule::BulblessThermometer {
                    cells: vec![78, 79, 69, 61, 70],
                }],
            ),
        ],
        SlowThermometer => [
            seed(
                "001502370060003900382690005090300082608900001005078069209460003400000010003700094",
                23,
                1,
                [PuzzleRule::SlowThermometer {
                    cells: vec![33, 32, 23],
                }],
            ),
            seed(
                "002000567048050000007010000801607350004108970600005002006090020300072000000501080",
                28,
                2,
                [PuzzleRule::SlowThermometer {
                    cells: vec![31, 30, 20, 28],
                }],
            ),
            seed(
                "500000910002104350914030000300786000006002500000040806000279100051460000070050000",
                61,
                3,
                [
                    PuzzleRule::SlowThermometer {
                        cells: vec![78, 79, 69, 61, 70],
                    },
                    PuzzleRule::Parity {
                        cells: vec![70],
                        parity: CellParity::Odd,
                    },
                ],
            ),
        ],
        LockedCandidates => [
            seed(
                "500960002010387006003012478000000627020000384000008500000890043209740005064200710",
                32,
                3,
                [
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Main,
                    },
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Anti,
                    },
                ],
            ),
            seed(
                "000002501004605020725400006600000108951048000000006050017503900462000300500104000",
                31,
                9,
                [
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Main,
                    },
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Anti,
                    },
                ],
            ),
            seed(
                "070200698406000000052000400080040700031002000004000000300467820020000145948000076",
                32,
                3,
                [
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Main,
                    },
                    PuzzleRule::Diagonal {
                        diagonal: Diagonal::Anti,
                    },
                ],
            ),
        ],
        Kropki => [
            seed(
                "000005706050000200000009835002910407048070003079063100007001028820000564360824070",
                60,
                9,
                [PuzzleRule::Kropki {
                    consecutive: MarkedPairs {
                        pairs: vec![[60, 61]],
                        negative: false,
                    },
                    ratio_two: MarkedPairs::default(),
                }],
            ),
            seed(
                "408100700000050008039000502003005001000000007800307604070509806000600329940032075",
                9,
                1,
                [PuzzleRule::Kropki {
                    consecutive: MarkedPairs::default(),
                    ratio_two: MarkedPairs {
                        pairs: vec![[0, 9]],
                        negative: false,
                    },
                }],
            ),
            seed(
                "200060000400017803009000000023098004700306580000000032950702001080041900100030070",
                12,
                5,
                [PuzzleRule::Kropki {
                    consecutive: MarkedPairs {
                        pairs: vec![[21, 22]],
                        negative: false,
                    },
                    ratio_two: MarkedPairs {
                        pairs: vec![[21, 12]],
                        negative: false,
                    },
                }],
            ),
        ],
        Xv => [
            seed(
                "136000280824170600070008001040900872710400000000007410060800093008010524457200000",
                63,
                9,
                [PuzzleRule::Xv {
                    five: MarkedPairs {
                        pairs: vec![[54, 63]],
                        negative: false,
                    },
                    ten: MarkedPairs::default(),
                }],
            ),
            seed(
                "900005600480016395005070000000123809200004050093000420001702908026400000700030000",
                18,
                1,
                [PuzzleRule::Xv {
                    five: MarkedPairs::default(),
                    ten: MarkedPairs {
                        pairs: vec![[18, 9]],
                        negative: false,
                    },
                }],
            ),
            seed(
                "070600020000020409029005603040053100005017300000408507000000006000082750001006208",
                2,
                3,
                [PuzzleRule::Xv {
                    five: MarkedPairs {
                        pairs: vec![[48, 57]],
                        negative: false,
                    },
                    ten: MarkedPairs {
                        pairs: vec![[3, 2]],
                        negative: false,
                    },
                }],
            ),
        ],
        AdjacentTotal => [
            seed(
                "974000820286930400030002009060100238390600000000003690040200017002090586653800000",
                63,
                1,
                [PuzzleRule::AdjacentTotal {
                    cells: [54, 63],
                    sum: 15,
                }],
            ),
            seed(
                "100006700590027416006080000000234901300005060014000530002803109037500000800040000",
                18,
                2,
                [PuzzleRule::AdjacentTotal {
                    cells: [18, 9],
                    sum: 12,
                }],
            ),
            seed(
                "080700030000030501031006704050064200006028400000509608000000007000093860002007309",
                2,
                4,
                [
                    PuzzleRule::AdjacentTotal {
                        cells: [48, 57],
                        sum: 7,
                    },
                    PuzzleRule::AdjacentTotal {
                        cells: [3, 2],
                        sum: 12,
                    },
                ],
            ),
        ],
        WhispersHouseSupport => [
            seed(
                "431500762976002185258761394382157649795624813164903527617009258529876431843215976",
                4,
                8,
                [
                    PuzzleRule::Whispers {
                        cells: vec![12, 4, 13],
                        min_difference: 5,
                    },
                    PuzzleRule::Whispers {
                        cells: vec![57, 49],
                        min_difference: 5,
                    },
                ],
            ),
            seed(
                "431598762976432185258761090302157600795620010164983527617349250529876431843215976",
                35,
                8,
                [PuzzleRule::Whispers {
                    cells: vec![26, 35, 44],
                    min_difference: 5,
                }],
            ),
            seed(
                "031598762976432185258761394002157609705624013160980527617349258529876431840215976",
                37,
                8,
                [PuzzleRule::Whispers {
                    cells: vec![27, 37, 47],
                    min_difference: 5,
                }],
            ),
        ],
        Whispers => [
            seed(
                "000004180000000003340980072013070400082451097700063005800040729450090830100730000",
                10,
                2,
                [PuzzleRule::Whispers {
                    cells: vec![10, 20, 11],
                    min_difference: 5,
                }],
            ),
            seed(
                "010005009709600100305092608000000500590080060002500004200010745050004300874050000",
                4,
                4,
                [PuzzleRule::Whispers {
                    cells: vec![25, 15, 14, 4],
                    min_difference: 5,
                }],
            ),
            seed(
                "800000000000070006007005002070208061208004009030007040100000020723091080490082305",
                2,
                4,
                [PuzzleRule::Whispers {
                    cells: vec![21, 12, 3, 2, 1],
                    min_difference: 4,
                }],
            ),
        ],
        CageCombinations => [
            seed(
                "000800106001070040000401870098000657140760390005080020060298704410000500027510060",
                41,
                2,
                [PuzzleRule::KillerCages {
                    cages: vec![cage(8, &[41, 50])],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
            seed(
                "270005013516400008000900200800091604100703002000060070900026007600070820000000346",
                45,
                4,
                [PuzzleRule::KillerCages {
                    cages: vec![cage(12, &[27, 36, 45])],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
            seed(
                "700000038306800057000017904080730400040061080005020000000500070028106000560000801",
                58,
                4,
                [PuzzleRule::KillerCages {
                    cages: vec![cage(25, &[66, 67, 58, 59])],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
        ],
        AlternativeCage => [
            seed(
                "023056789056789123789123456234567891567891234891234567345678912678912345912345678",
                0,
                4,
                [PuzzleRule::AlternativeCages {
                    cages: vec![AlternativeCageSpec {
                        cells: vec![0],
                        sums: [1, 5],
                    }],
                }],
            ),
            seed(
                "123456789056789123089123056234567891567891234891234567345678912678912345912345678",
                18,
                4,
                [PuzzleRule::AlternativeCages {
                    cages: vec![AlternativeCageSpec {
                        cells: vec![18],
                        sums: [7, 9],
                    }],
                }],
            ),
            seed(
                "123456789056789123789123456234567891567891234891234567305678912678912345012305678",
                72,
                4,
                [PuzzleRule::AlternativeCages {
                    cages: vec![AlternativeCageSpec {
                        cells: vec![72],
                        sums: [8, 9],
                    }],
                }],
            ),
        ],
        Between => [
            seed(
                "700320006950061270060078150010640030003010040400000080004500710035006020097084360",
                42,
                9,
                [PuzzleRule::Between {
                    cells: vec![52, 42, 43],
                }],
            ),
            seed(
                "405000003036470802009800005340186000960000001050020476070060000600007208000043060",
                29,
                2,
                [PuzzleRule::Between {
                    cells: vec![46, 37, 29, 20],
                }],
            ),
            seed(
                "010030500000400070045820060000970000900203040268105000800512607026007000003080000",
                29,
                4,
                [PuzzleRule::Between {
                    cells: vec![46, 45, 37, 28, 29],
                }],
            ),
        ],
        PillArrow => [
            seed(
                "534678912672195008198342567859761423426853791713924856961537284287419605345286179",
                16,
                3,
                [PuzzleRule::PillArrow {
                    pill: vec![7, 8],
                    cells: vec![16, 17],
                    from_tens: false,
                    from_hundreds: false,
                }],
            ),
            seed(
                "534678910672195348198340507859761403426853791713924856961537284287419635345286179",
                25,
                2,
                [PuzzleRule::PillArrow {
                    pill: vec![32, 33],
                    cells: vec![25, 17],
                    from_tens: false,
                    from_hundreds: false,
                }],
            ),
            seed(
                "534678912670195348198342567859761423400853791713924856961537284287419635345286179",
                38,
                2,
                [PuzzleRule::PillArrow {
                    pill: vec![46, 47],
                    cells: vec![38, 30],
                    from_tens: false,
                    from_hundreds: false,
                }],
            ),
        ],
        NumberedRoom => [
            seed(
                "310206789209873156876159324637428591592631478481795632728314965960587213153962847",
                2,
                4,
                [PuzzleRule::NumberedRoom {
                    cells: (0..9).collect(),
                    digit: 5,
                }],
            ),
            seed(
                "315246789209873156076159020637428591592631478081795632728314965964587213153962847",
                18,
                4,
                [PuzzleRule::NumberedRoom {
                    cells: (0..9).map(|row| row * 9).collect(),
                    digit: 8,
                }],
            ),
            seed(
                "015206789209873156876159324637428591592631478081795632728314965964587213153962847",
                0,
                4,
                [PuzzleRule::NumberedRoom {
                    cells: (0..9).rev().collect(),
                    digit: 3,
                }],
            ),
        ],
        NumberedRoomPillArrow => [
            numbered_room_pill_seed(0),
            numbered_room_pill_seed(1),
            numbered_room_pill_seed(2),
        ],
        Lockout => [
            seed(
                "034678902672195348198342067859761423426853791713924806961537284287419635345286179",
                7,
                5,
                [PuzzleRule::Lockout {
                    cells: vec![6, 7, 8],
                }],
            ),
            seed(
                "534678912672105048198042567859761423426853791713924856961507284287419635345286179",
                13,
                3,
                [PuzzleRule::Lockout {
                    cells: vec![3, 13, 12],
                }],
            ),
            seed(
                "534078912672195348198042507859761423426853791713924856961537284287419635345286179",
                21,
                6,
                [PuzzleRule::Lockout {
                    cells: vec![13, 21, 22],
                }],
            ),
        ],
        Arrow => [
            seed(
                "000600410010300025008000306253846079400592600900030000000403760020960541800057000",
                5,
                5,
                [PuzzleRule::Arrow {
                    cells: vec![15, 7],
                    circle: 5,
                }],
            ),
            seed(
                "000000007200000061010000200100600083408002070006740050672581009540070608083004700",
                65,
                9,
                [PuzzleRule::Arrow {
                    cells: vec![64, 56, 65],
                    circle: 55,
                }],
            ),
            seed(
                "003601809080000001971028046000080070097210000008000000005000004000802300140563080",
                33,
                5,
                [
                    PuzzleRule::Arrow {
                        cells: vec![40, 41, 33],
                        circle: 50,
                    },
                    PuzzleRule::Parity {
                        cells: vec![33],
                        parity: CellParity::Odd,
                    },
                ],
            ),
        ],
        GlobalEntropy => [
            seed(
                "000018290081900507000006800000800410060000000030005002200009074710000003090000000",
                16,
                4,
                [PuzzleRule::GlobalEntropy { groups: Vec::new() }],
            ),
            seed(
                "020000004059002000400006002200590008580004961000000200040003000705040000000015000",
                4,
                3,
                [PuzzleRule::GlobalEntropy { groups: Vec::new() }],
            ),
            seed(
                "304010000000020000050030400020046000000000000000350070005060040000070000000080506",
                57,
                1,
                [PuzzleRule::GlobalEntropy { groups: Vec::new() }],
            ),
        ],
        EntropyQuadruple => [
            seed(
                "364519720091020060258607401000740100000091004410358672185960240642000903007482016",
                25,
                3,
                [
                    PuzzleRule::GlobalEntropy { groups: Vec::new() },
                    PuzzleRule::Quadruple {
                        top_left: 16,
                        digits: vec![5, 6],
                    },
                ],
            ),
            seed(
                "186005040000067800030801025600270483000103276273006051067538190392710500850090704",
                11,
                5,
                [
                    PuzzleRule::GlobalEntropy { groups: Vec::new() },
                    PuzzleRule::Quadruple {
                        top_left: 11,
                        digits: vec![4, 8],
                    },
                ],
            ),
            seed(
                "060007200908320004700500608007200000600070002029008500300000006251639007890714000",
                48,
                4,
                [
                    PuzzleRule::GlobalEntropy { groups: Vec::new() },
                    PuzzleRule::Quadruple {
                        top_left: 38,
                        digits: vec![9, 9],
                    },
                ],
            ),
        ],
        Entropic => [
            seed(
                "000678002000005040198000507009000020426850001700900800060507200280000030040006070",
                50,
                1,
                [PuzzleRule::Entropic {
                    cells: vec![41, 50],
                }],
            ),
            seed(
                "530600900000105008100302060050001020420053001010004800960000284007010000000200170",
                58,
                7,
                [PuzzleRule::Entropic {
                    cells: vec![58, 68, 77, 78],
                }],
            ),
            seed(
                "530600010000090040190342500000700000006803001000004050900030284207010605345000000",
                26,
                6,
                [
                    PuzzleRule::Entropic {
                        cells: vec![7, 16, 26, 34, 33],
                    },
                    PuzzleRule::Parity {
                        cells: vec![33],
                        parity: CellParity::Even,
                    },
                ],
            ),
        ],
        Modular => [
            seed(
                "500670912602000040090300500800001003020803790003004000001030000087000005045280000",
                33,
                6,
                [PuzzleRule::Modular {
                    cells: vec![33, 41],
                }],
            ),
            seed(
                "530000900000105008008000007859700400406800000703000806960507000007009630300206009",
                23,
                4,
                [PuzzleRule::Modular {
                    cells: vec![33, 23, 31, 32],
                }],
            ),
            seed(
                "004608012670100000090302507050060003000000790000000850901007204000009000005280179",
                13,
                4,
                [
                    PuzzleRule::Modular {
                        cells: vec![14, 13, 22, 23, 31],
                    },
                    PuzzleRule::Parity {
                        cells: vec![31],
                        parity: CellParity::Even,
                    },
                ],
            ),
        ],
        Renban => [
            seed(
                "004027860000510070720040910583170609270009038906050100095000700000090406000000300",
                23,
                8,
                [PuzzleRule::Renban {
                    cells: vec![23, 22, 12],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "761090002025008000008100540000803004500020000010400200090081400052049008806205300",
                56,
                3,
                [PuzzleRule::Renban {
                    cells: vec![57, 56, 64, 72],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "000501020000002050020746100100093075050400000009005630680000001310000962090000300",
                13,
                3,
                [
                    PuzzleRule::Renban {
                        cells: vec![23, 31, 21, 13, 3],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::Parity {
                        cells: vec![3],
                        parity: CellParity::Odd,
                    },
                ],
            ),
        ],
        LittleKiller => [
            seed(
                "900038002052000310038020950305286700700090000000740605003860009074900536069300000",
                42,
                1,
                [PuzzleRule::LittleKiller {
                    cells: vec![2, 12, 22, 32, 42, 52, 62],
                    direction: ClueDirection::SouthEast,
                    sum: 41,
                }],
            ),
            seed(
                "400600070027108900069700020006903002073020000100080703005869201008200507000000009",
                43,
                8,
                [PuzzleRule::LittleKiller {
                    cells: vec![75, 67, 59, 51, 43, 35],
                    direction: ClueDirection::NorthEast,
                    sum: 28,
                }],
            ),
            seed(
                "007010300008000009210400657001605903000000006506000070700000201003047065680000034",
                14,
                3,
                [PuzzleRule::LittleKiller {
                    cells: vec![4, 14, 24, 34, 44],
                    direction: ClueDirection::SouthEast,
                    sum: 23,
                }],
            ),
        ],
        LittleKillerHouseSupport => [
            seed(
                "910003506804100370700469000503006801100500700200001003009050124000000030000602007",
                76,
                8,
                [PuzzleRule::LittleKiller {
                    cells: vec![36, 46, 56, 66, 76],
                    direction: ClueDirection::SouthEast,
                    sum: 30,
                }],
            ),
            seed(
                "040000301072000940900630200730000400085000600000920073100000890500406100824010760",
                14,
                8,
                [PuzzleRule::LittleKiller {
                    cells: vec![44, 34, 24, 14, 4],
                    direction: ClueDirection::NorthWest,
                    sum: 23,
                }],
            ),
            seed(
                "601020000938000000002943100000680043083450700000097508060039001070000090009065070",
                68,
                2,
                [PuzzleRule::LittleKiller {
                    cells: vec![76, 68, 60, 52, 44],
                    direction: ClueDirection::NorthEast,
                    sum: 28,
                }],
            ),
        ],
        RenbanSumRayHouses => [
            seed(
                "290000106560100820800276090029600000000090000030450000050004710746801930000700600",
                44,
                4,
                [
                    PuzzleRule::LittleKiller {
                        cells: vec![44, 34, 24, 14, 4],
                        direction: ClueDirection::NorthWest,
                        sum: 28,
                    },
                    PuzzleRule::Renban {
                        cells: vec![14, 4],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
            seed(
                "000000268500020903030090400200009075380004102795802300050001000010900024809500000",
                4,
                4,
                [
                    PuzzleRule::LittleKiller {
                        cells: vec![4, 12, 20, 28, 36],
                        direction: ClueDirection::SouthWest,
                        sum: 16,
                    },
                    PuzzleRule::Renban {
                        cells: vec![28, 36],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
            seed(
                "530600200070030000002005060010308400800000070603050802050400700020103540360009128",
                4,
                1,
                [
                    PuzzleRule::LittleKiller {
                        cells: vec![4, 14, 24, 34, 44],
                        direction: ClueDirection::SouthEast,
                        sum: 26,
                    },
                    PuzzleRule::Renban {
                        cells: vec![14, 24],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
        ],
        RenbanLockedDigit => [
            seed(
                "080009030000007051539614000008421000274003510000000000010000004300040279040370085",
                45,
                6,
                [PuzzleRule::Renban {
                    cells: vec![48, 49, 50, 51],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "000201809809050002020048000508002093040000000010067000000029406000600731056374020",
                2,
                3,
                [PuzzleRule::Renban {
                    cells: vec![27, 36, 37, 38, 47],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "008205000000836001320410080450000600000001040196000832563000020001040703004600090",
                30,
                7,
                [PuzzleRule::Renban {
                    cells: vec![32, 40, 48],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
        ],
        RenbanGroupCounts => [
            renban_group_seed(
                "570060003001000000000000050305000040000053000200000905023080590050030010108000000",
                2,
                2,
            ),
            renban_group_seed(
                "500000003000000060400300058005920000090050000000000005703080500050000012100090000",
                5,
                6,
            ),
            renban_group_seed(
                "009801003030000700000079150005908040600053000084007005723106500950004800108090006",
                18,
                8,
            ),
        ],
        RenbanHouseSupport => [
            seed(
                "000800106001070040000401870098000657140760390005080020060298704410000500027510060",
                18,
                3,
                [PuzzleRule::Renban {
                    cells: vec![20, 21, 22],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "408100700000050008039000502003005001000000007800307604070509806000600329940032075",
                9,
                1,
                [PuzzleRule::Renban {
                    cells: vec![18, 27, 36, 45],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
            seed(
                "008205000000836001320410080450000600000001040196000832563000020001040703004600090",
                31,
                9,
                [PuzzleRule::Renban {
                    cells: vec![40, 49, 58, 67, 76],
                    segments: None,
                    ignored_cells: None,
                }],
            ),
        ],
        RenbanSum => [
            seed(
                "490081700000427068000900421300200094056009080800060010070000205001304806000000030",
                76,
                5,
                [
                    PuzzleRule::Renban {
                        cells: vec![36, 46, 56],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![36, 46, 56, 66, 76],
                        direction: ClueDirection::SouthEast,
                        sum: 19,
                    },
                ],
            ),
            seed(
                "710900004004573802058000069207000000109820300030000900070081003500036000080090601",
                61,
                2,
                [
                    PuzzleRule::Renban {
                        cells: vec![77, 69],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![77, 69, 61, 53],
                        direction: ClueDirection::NorthEast,
                        sum: 21,
                    },
                ],
            ),
            seed(
                "601080000070004500080000100090310870000070950820400600050001369712090080006008210",
                44,
                1,
                [
                    PuzzleRule::Renban {
                        cells: vec![68, 76],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![44, 52, 60, 68, 76],
                        direction: ClueDirection::SouthWest,
                        sum: 17,
                    },
                ],
            ),
        ],
        RenbanSumHouse => [
            seed(
                "063907010097052608100300000004000070000001004200740061080570000051020309009000527",
                76,
                3,
                [
                    PuzzleRule::Renban {
                        cells: vec![66, 56, 46],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![76, 66, 56, 46, 36],
                        direction: ClueDirection::NorthWest,
                        sum: 19,
                    },
                    PuzzleRule::Renban {
                        cells: vec![76, 67, 77],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
            seed(
                "002600080001007009000080500024700805080042736007809200006008003040060001293400070",
                25,
                4,
                [
                    PuzzleRule::Renban {
                        cells: vec![25, 35],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![5, 15, 25, 35],
                        direction: ClueDirection::SouthEast,
                        sum: 18,
                    },
                    PuzzleRule::Renban {
                        cells: vec![15, 16, 24],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
            seed(
                "609800010810900070734251900950000000063020800207300000400103005086700401000000080",
                44,
                4,
                [
                    PuzzleRule::Renban {
                        cells: vec![60, 52, 44],
                        segments: None,
                        ignored_cells: None,
                    },
                    PuzzleRule::LittleKiller {
                        cells: vec![76, 68, 60, 52, 44],
                        direction: ClueDirection::NorthEast,
                        sum: 24,
                    },
                    PuzzleRule::Renban {
                        cells: vec![52, 43],
                        segments: None,
                        ignored_cells: None,
                    },
                ],
            ),
        ],
        KropkiHouseSupport => [
            white_dot_seed(
                "000170000106400092287900040608300905009208030003590016090604000800053260060000100",
                [23, 24],
                22,
                6,
            ),
            white_dot_seed(
                "050002080006085092200006040008040925509060007003590010092010308040003009065020004",
                [30, 39],
                30,
                7,
            ),
            white_dot_seed(
                "900002000006400792287930041008340920010260400000090810000610008040003009005029070",
                [14, 23],
                3,
                8,
            ),
        ],
        ThermometerHouseSupport => [
            seed(
                "926085300070910000518060907084006790200807000705001048000070509000030002007000403",
                48,
                2,
                [PuzzleRule::Thermometer {
                    cells: vec![48, 47, 46, 45, 54],
                }],
            ),
            seed(
                "926085014473900056508400907084200091291047600000391008800000069000000100100000083",
                55,
                4,
                [PuzzleRule::Thermometer {
                    cells: vec![57, 56, 55, 64, 73],
                }],
            ),
            seed(
                "006085004073002056018060927084000790091007605060300040802070000000030000150620003",
                60,
                4,
                [PuzzleRule::Thermometer {
                    cells: vec![59, 60, 61, 70, 79],
                }],
            ),
        ],
        RegionSumHouse => [
            region_sum_house_seed(
                "840700560306000901070156430508000200900210050127060803012000080400000620705630000",
                79,
                4,
                true,
            ),
            region_sum_house_seed(
                "840000000356020901009006030508340209000218000007000000012079305493000000780030100",
                61,
                4,
                true,
            ),
            region_sum_house_seed(
                "000790502306020071000106030568000009004208756127960000610479000003501000000002104",
                60,
                2,
                false,
            ),
        ],
        RegionSumDistinct => [
            seed(
                "307500942192704050408029007020905030709630425043070860904017000080090070001000004",
                78,
                3,
                [PuzzleRule::RegionSum {
                    cells: vec![76, 77, 78, 69, 60, 51],
                    group_by_region: false,
                    segments: None,
                }],
            ),
            seed(
                "840700560000800070279000408000300019900010750007000043600009305093581607085032104",
                49,
                5,
                [PuzzleRule::RegionSum {
                    cells: vec![49, 48, 47, 37, 27, 18, 9, 10, 1, 2, 3, 13, 23, 32, 41],
                    group_by_region: false,
                    segments: None,
                }],
            ),
            seed(
                "001004708080703090009005403068341050503600104010250639807000900030400801002000000",
                62,
                6,
                [PuzzleRule::RegionSum {
                    cells: vec![16, 26, 34, 44, 52, 62, 70],
                    group_by_region: false,
                    segments: None,
                }],
            ),
        ],
        RegionSum => [
            seed(
                "913070400002000071700040000605710234070006010100400760056807020890304050237600000",
                60,
                3,
                [PuzzleRule::RegionSum {
                    cells: vec![60, 69, 59],
                    group_by_region: false,
                    segments: None,
                }],
            ),
            seed(
                "100600900003000006420305870072080000004001067901000348810000600000058094209000780",
                8,
                5,
                [PuzzleRule::RegionSum {
                    cells: vec![35, 26, 16, 8],
                    group_by_region: false,
                    segments: None,
                }],
            ),
            seed(
                "430796050060003910805001007600204080000009000050000640080000003020948000570302000",
                54,
                1,
                [PuzzleRule::RegionSum {
                    cells: vec![54, 64, 56, 57, 66],
                    group_by_region: false,
                    segments: None,
                }],
            ),
        ],
        CageHouseSum => [
            seed(
                "497800500008920406002007090060050007070006004004730019000600902026310080045209061",
                27,
                2,
                [PuzzleRule::KillerCages {
                    cages: vec![
                        cage(12, &[36, 37, 38]),
                        cage(16, &[39, 40, 41]),
                        cage(13, &[42, 43]),
                    ],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
            seed(
                "709020500500000600060075038640010080000000100000030400097502010850000720214860095",
                8,
                4,
                [PuzzleRule::KillerCages {
                    cages: vec![cage(20, &[17, 26, 35, 44]), cage(24, &[53, 62, 71, 80])],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
            seed(
                "006089502500000060201000070705200089020090000060870100050000016010537004807001000",
                17,
                3,
                [PuzzleRule::KillerCages {
                    cages: vec![
                        cage(13, &[9, 10]),
                        cage(14, &[11, 12, 13]),
                        cage(17, &[14, 15, 16]),
                        cage(9, &[17, 26]),
                    ],
                    cover_grid: false,
                    allow_repeats: false,
                }],
            ),
        ],
        Sandwich => [
            seed(
                "602000010008604000040031027190008342020140705054090000080719056001450080900002001",
                1,
                7,
                [PuzzleRule::Sandwich {
                    cells: vec![0, 1, 2, 3, 4, 5, 6, 7, 8],
                    direction: ClueDirection::East,
                    sum: 20,
                }],
            ),
            seed(
                "009006248104980705000000019290600000500809032043000000000390050930000007408127000",
                0,
                7,
                [PuzzleRule::Sandwich {
                    cells: vec![72, 63, 54, 45, 36, 27, 18, 9, 0],
                    direction: ClueDirection::North,
                    sum: 28,
                }],
            ),
            seed(
                "250090670000002900903000001002431007170000300500007106010250080000608013000000402",
                38,
                4,
                [PuzzleRule::Sandwich {
                    cells: vec![44, 43, 42, 41, 40, 39, 38, 37, 36],
                    direction: ClueDirection::West,
                    sum: 31,
                }],
            ),
        ],
        BorderSum => [
            seed(
                "023056789056789123789123456234567891567891234891234567345678912678912345912345678",
                0,
                4,
                [PuzzleRule::BorderSum {
                    cells: (0..9).collect(),
                    direction: ClueDirection::East,
                    sum: 6,
                }],
            ),
            seed(
                "123456789056789123789123456234567891567891234891234567305678912678912345012305678",
                72,
                4,
                [PuzzleRule::BorderSum {
                    cells: (72..81).collect(),
                    direction: ClueDirection::East,
                    sum: 12,
                }],
            ),
            seed(
                "123456789056789123089123056234567891567891234891234567345678912678912345912345678",
                18,
                4,
                [PuzzleRule::BorderSum {
                    cells: (18..27).collect(),
                    direction: ClueDirection::East,
                    sum: 24,
                }],
            ),
        ],
        XSum => [
            seed(
                "000300005074081000021500000000800564005026703067950000000704829003098601008165047",
                0,
                8,
                [PuzzleRule::XSum {
                    cells: vec![0, 1, 2, 3, 4, 5, 6, 7, 8],
                    direction: ClueDirection::East,
                    sum: 32,
                }],
            ),
            seed(
                "085420030000057002207006548000200000700000000600105023526000309000093206000602401",
                16,
                6,
                [PuzzleRule::XSum {
                    cells: vec![79, 70, 61, 52, 43, 34, 25, 16, 7],
                    direction: ClueDirection::North,
                    sum: 28,
                }],
            ),
            seed(
                "400000590000079062009040000007008921003020054258401000000000040900254000300087005",
                64,
                8,
                [PuzzleRule::XSum {
                    cells: vec![71, 70, 69, 68, 67, 66, 65, 64, 63],
                    direction: ClueDirection::West,
                    sum: 36,
                }],
            ),
        ],
        Skyscrapers => [
            seed(
                "006009850018574200290080700600410080070900620900256040020395000009000070001002938",
                72,
                7,
                [PuzzleRule::Skyscrapers {
                    cells: vec![72, 73, 74, 75, 76, 77, 78, 79, 80],
                    direction: ClueDirection::East,
                    count: 4,
                }],
            ),
            seed(
                "760103000000000800840007630039000418580401002000000096600070100123609005000000263",
                9,
                2,
                [PuzzleRule::Skyscrapers {
                    cells: vec![72, 63, 54, 45, 36, 27, 18, 9, 0],
                    direction: ClueDirection::North,
                    count: 1,
                }],
            ),
            seed(
                "018904700049000085037000000063000070800702306000630094070000000026000159300160000",
                24,
                2,
                [PuzzleRule::Skyscrapers {
                    cells: vec![26, 25, 24, 23, 22, 21, 20, 19, 18],
                    direction: ClueDirection::West,
                    count: 3,
                }],
            ),
        ],
        RowIndexer => [
            seed(
                "120456789056789120789123456234567891567891234891234567045678912678912345912345678",
                9,
                3,
                [PuzzleRule::RowIndexer { cells: vec![9] }],
            ),
            seed(
                "123456789056789123089123056234567891567891234891234567345678912678912345912345678",
                18,
                4,
                [PuzzleRule::RowIndexer { cells: vec![18] }],
            ),
            seed(
                "123456789056789123789123456230567891560891230891234567345678912678912345912345678",
                38,
                4,
                [PuzzleRule::RowIndexer { cells: vec![38] }],
            ),
        ],
        SameParityLine => [
            seed(
                "041000700000104200587062100078603000023057609900281004300700025792000000005029060",
                80,
                8,
                [PuzzleRule::SameParityLine { cells: vec![2, 80] }],
            ),
            seed(
                "000370000002000005805400639000080026000000007010200080027008001406090003001000860",
                16,
                1,
                [PuzzleRule::SameParityLine {
                    cells: vec![11, 16],
                }],
            ),
            seed(
                "890104072020800014000005900100050030080603149000000007210009700057280000340000000",
                61,
                5,
                [PuzzleRule::SameParityLine {
                    cells: vec![54, 61],
                }],
            ),
        ],
        ParityLine => [
            seed(
                "041000700000104200587062100078603000023057609900281004300700025792000000005029060",
                80,
                8,
                [PuzzleRule::ParityLine {
                    cells: vec![79, 80],
                }],
            ),
            seed(
                "000370000002000005805400639000080026000000007010200080027008001406090003001000860",
                16,
                1,
                [PuzzleRule::ParityLine {
                    cells: vec![17, 16],
                }],
            ),
            seed(
                "890104072020800014000005900100050030080603149000000007210009700057280000340000000",
                61,
                5,
                [PuzzleRule::ParityLine {
                    cells: vec![60, 61],
                }],
            ),
        ],
        AmbiguousLine => [
            seed(
                "534678900672195348198342567859761403426853791713924856961537284287419635345286179",
                7,
                2,
                [PuzzleRule::AmbiguousLines {
                    lines: vec![ambiguous_practice_line(vec![7, 2, 4])],
                }],
            ),
            seed(
                "534678900672195348198342567859761403426803791713924856961537284287419635345286179",
                7,
                2,
                [PuzzleRule::AmbiguousLines {
                    lines: vec![ambiguous_practice_line(vec![7, 16, 10])],
                }],
            ),
            seed(
                "534678900672195348198342567859761403426853791713924856961537284287419605345286179",
                7,
                2,
                [PuzzleRule::AmbiguousLines {
                    lines: vec![ambiguous_practice_line(vec![7, 22, 26])],
                }],
            ),
        ],
        AverageArrow => [
            seed(
                "000600410010300025008000306253846079400592600900030000000403760020960541800057000",
                0,
                3,
                [PuzzleRule::AverageArrow {
                    circle: 0,
                    cells: vec![1, 8],
                }],
            ),
            seed(
                "000000007200000061010000200100600083408002070006740050672581009540070608083004700",
                5,
                5,
                [PuzzleRule::AverageArrow {
                    circle: 0,
                    cells: vec![5, 14],
                }],
            ),
            seed(
                "003601809080000001971028046000080070097210000008000000005000004000802300140563080",
                50,
                4,
                [PuzzleRule::AverageArrow {
                    circle: 0,
                    cells: vec![7, 50],
                }],
            ),
        ],
        ProductArrow => [
            seed(
                "000600410010300025008000306253846079400592600900030000000403760020960541800057000",
                0,
                3,
                [PuzzleRule::ProductArrow {
                    circle: 0,
                    cells: vec![22, 23],
                }],
            ),
            seed(
                "000000007200000061010000200100600083408002070006740050672581009540070608083004700",
                0,
                3,
                [PuzzleRule::ProductArrow {
                    circle: 0,
                    cells: vec![2, 4],
                }],
            ),
            seed(
                "003601809080000001971028046000080070097210000008000000005000004000802300140563080",
                50,
                4,
                [PuzzleRule::ProductArrow {
                    circle: 11,
                    cells: vec![33, 50],
                }],
            ),
        ],
        Copycat => [
            copycat_seed(
                "534678912002195348198342567859761423426853791713924856901537284287419635345286179",
                10,
                6,
                vec![3, 10],
                [&[10, 0], &[4, 14]],
            ),
            copycat_seed(
                "534678912672195348198342567809761403426853791713924806961537284287419635345286179",
                34,
                5,
                vec![0, 34, 1],
                [&[34, 24], &[14, 23]],
            ),
            copycat_seed(
                "534678912672195348198342567859761423426853791713924856961537284280419630340286179",
                65,
                5,
                vec![0, 65, 1, 2],
                [&[65, 55], &[3, 4]],
            ),
        ],
        FullHouse | NakedSingle | HiddenSingle | Classic(_) => {
            unreachable!("these use the classic exercise library")
        }
    }
}

fn copycat_seed(
    givens: &'static str,
    cell: usize,
    digit: u8,
    distinct_cells: Vec<usize>,
    lines: [&[usize]; 2],
) -> ExampleSeed {
    seed(
        givens,
        cell,
        digit,
        [
            PuzzleRule::DistinctCells {
                cells: distinct_cells,
                color: None,
            },
            PuzzleRule::Copycat {
                lines: lines.map(|cells| cells.to_vec()),
            },
        ],
    )
}

fn ambiguous_practice_line(cells: Vec<usize>) -> AmbiguousLine {
    AmbiguousLine {
        cells,
        interpretations: [
            AmbiguousLineInterpretation::Entropic,
            AmbiguousLineInterpretation::Modular,
            AmbiguousLineInterpretation::ParityLine,
        ]
        .into(),
        exactly: 2,
        closed: None,
    }
}

fn arrow_house_seed<const N: usize>(
    givens: &'static str,
    target: usize,
    digit: u8,
    paths: [&[usize]; N],
) -> ExampleSeed {
    seed(
        givens,
        target,
        digit,
        paths.map(|path| PuzzleRule::Arrow {
            circle: path[0],
            cells: path[1..].to_vec(),
        }),
    )
}

fn numbered_room_pill_seed(orientation: u8) -> ExampleSeed {
    let (room, givens, digit_cell) = match orientation {
        0 => (
            (0..9).collect(),
            "130268759269571348078309126817625493092813675653794812725136984986457231341982567",
            9,
        ),
        1 => (
            (0..9).map(|row| row * 9).collect(),
            "130268759269571348078309126817625493092813675653794812725136984986457231341982567",
            9,
        ),
        _ => (
            (0..9).rev().collect(),
            "630289751281576349079301628967825413012963875853714962725638194198457236346192587",
            9,
        ),
    };
    let (target, partner) = (18, 19);
    seed(
        givens,
        target,
        4,
        [PuzzleRule::NumberedRoomPillArrow {
            pill: vec![
                PillDigitSource::NumberedRoom { cells: room },
                PillDigitSource::Cell {
                    cell: digit_cell,
                },
            ],
            shaft: vec![
                PillDigitSource::Cell { cell: target },
                PillDigitSource::Cell { cell: partner },
            ],
        }],
    )
}
