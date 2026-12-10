import { ScenarioPresetBundle } from './types';

export const ATTRACTION_AND_TRANSIT_PRESET: ScenarioPresetBundle = {
  presetCode: 'attraction_and_transit_tickets',
  title: '景点与交通购票',
  defaultInput: '海外旅游购买景点门票、地铁或火车票以及问路换乘',
  category: '日常出行',
  scenarioTitle: '海外景点购票与公共交通出行',
  assumptions: [
    '默认按实用入门（beginner）水平预置完整课程与教材，打开即学',
    '覆盖博物馆/景点买票、地铁公交购卡乘车、城际火车选座换乘以及街头问路打车的常见场景',
    '如需针对特定国家/城市交通系统定制，可随时点击右上角“重新生成”',
  ],
  lessons: [
    {
      title: '景点售票处购票、优惠与语音导览',
      summary: '购买成人/学生门票、核对特展与通票差异、租借中文语音导览及确认拍照与入场规则',
      sortOrder: 1,
      previewExpressions: [
        'Two adult tickets, please.',
        'Does general admission include the special exhibition?',
        'Do you have an audio guide in Chinese?',
        'Is photography allowed inside?',
      ],
      communicationTask: {
        goalDescription: '在海外博物馆或景区窗口顺利买票、确认套票与优惠、租借中文导览并了解参观规定',
        successCriteria: '清楚说出购票张数与类型，听懂工作人员关于入场时段、特展加价和导览押金的说明',
      },
      material: {
        lessonOverview: '去海外博物馆、展望台或历史景点时，票种常常分普通票、特展票、分时段入场票。本课整理了高频开口表达与 4 类售票员常见回应，帮你轻松买票、问优惠、租中文语音导览并确认入场规定。',
        groups: [
          {
            title: '买票、优惠与套票确认',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'phrase',
                english: 'Hi, two adult tickets, please.',
                meaningZh: '你好，请给我两张成人票。',
                usageNote: '买票最直接自然。其他常见票种：one student ticket（学生票）、one child ticket（儿童票）、senior ticket（长者票）。',
                exampleEn: 'Hi there, two adult tickets for today, please.',
                exampleZh: '你好，买两张今天的成人票，谢谢。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Does general admission include the special exhibition?',
                meaningZh: '普通门票包含特展吗？',
                usageNote: 'general admission 是博物馆“常规展普通票”的标准术语，很多特展（special exhibition）需要额外加钱。',
                exampleEn: 'Quick question—does general admission include the special exhibition upstairs?',
                exampleZh: '顺便问一下，普通门票包含楼上的特展吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is there any student discount with an international ID?',
                meaningZh: '凭国际学生证有学生优惠吗？',
                usageNote: '海外景点对学生、青年（under 26）或城市通票（City Pass）常有折扣，顺口问一句能省不少钱。',
                exampleEn: 'Is there any student discount if I show my student ID?',
                exampleZh: '出示学生证的话可以享受学生优惠吗？',
              },
            ],
          },
          {
            title: '语音导览与入场物品规定',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do you have an audio guide in Chinese?',
                meaningZh: '请问有中文语音导览吗？',
                usageNote: 'audio guide 是语音导览器，也可以问 Mandarin（普通话），比如 Do you have an audio guide in Mandarin?',
                exampleEn: 'Could we also rent two audio guides in Chinese?',
                exampleZh: '我们可以顺便租两台中文语音导览吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do I need to check my backpack?',
                meaningZh: '我的双肩包需要寄存吗？',
                usageNote: '博物馆里 check a bag / coat 不是“检查”，而是“存包/存外套”（在 cloakroom / coat check 存包处）。',
                exampleEn: 'My backpack is a bit large—do I need to check it before going in?',
                exampleZh: '我这个双肩包有点大，进去之前需要寄存吗？',
              },
            ],
          },
          {
            title: '拍照、复入园与闭馆时间',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is photography allowed inside?',
                meaningZh: '里面允许拍照吗？',
                usageNote: '比 Can I take photos 稍微正式一点，博物馆工作人员通常还会补充 without flash（禁止闪光灯）。',
                exampleEn: 'Excuse me, is photography allowed inside the main gallery?',
                exampleZh: '不好意思，主展厅里面允许拍照吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is re-entry allowed with this ticket?',
                meaningZh: '凭这张票出去后还能再次入场吗？',
                usageNote: '逛大型博物馆或景区时，中午出去吃饭前问清楚是否允许 re-entry（再次入园）非常实用。',
                exampleEn: 'If we step out for lunch, is re-entry allowed with this ticket?',
                exampleZh: '如果我们出去吃午饭，凭这张票还能再进来吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'What time do you close today?',
                meaningZh: '请问今天几点闭馆？',
                usageNote: '也可以顺便留意 last entry（最晚入场时间），通常比正式闭馆早 30 到 45 分钟。',
                exampleEn: 'Thanks! What time do you close today, and when is the last entry?',
                exampleZh: '谢谢！今天几点闭馆，最晚几点停止入场？',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '下一场可入场时段是下午两点半',
            usageNote: '听到分时段入场提示时，先核对行程是否来得及，合适就确认购票，不合适再问更早或更晚的场次。',
            variants: [
              {
                text: 'The next available entry slot is at 2:30 p.m.',
                style: 'standard',
              },
              {
                text: 'Next open time to get in is two-thirty.',
                style: 'casual',
              },
              {
                text: 'Our earliest remaining admission window opens at half past two.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '今天的门票已经全部售罄',
              '下午两点半之后将停止售票',
              '特展厅目前临时关闭维护',
            ],
            suggestedResponses: [
              {
                en: '2:30 works great, thank you.',
                zh: '两点半很合适，谢谢。',
              },
              {
                en: 'Is there anything earlier than 2:30?',
                zh: '请问有比两点半更早的场次吗？',
              },
            ],
          },
          {
            meaningZh: '语音导览每台五美元，过安检后领取',
            usageNote: '确认价格与领取位置后，直接告知需要几台，并顺便留意是否需要留证件或押金。',
            variants: [
              {
                text: 'Audio guides are five dollars each and you can pick them up right past security.',
                style: 'standard',
              },
              {
                text: 'They are five bucks apiece—just grab yours right after the bag check.',
                style: 'casual',
              },
              {
                text: 'Headset rentals cost $5 per device at the counter beyond the screening area.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '语音导览免费但需要押护照',
              '目前中文导览设备已经全部借出',
              '语音导览只能在官网提前预订',
            ],
            suggestedResponses: [
              {
                en: 'Great, let us add two audio guides, please.',
                zh: '好的，请再加两台语音导览。',
              },
              {
                en: 'Do I need to leave an ID for the audio guide?',
                zh: '租语音导览需要押证件吗？',
              },
            ],
          },
          {
            meaningZh: '大双肩包必须存到左边免费储物柜',
            usageNote: '听到存包要求时，先确认储物柜位置和是否需要硬币或押金，再把贵重物品随身带走。',
            variants: [
              {
                text: 'Large backpacks have to go in the free lockers over on your left.',
                style: 'standard',
              },
              {
                text: 'Big bags have to stay in those free lockers just to your left.',
                style: 'casual',
              },
              {
                text: 'Oversized rucksacks must be stored in the complimentary cubbies off to your left.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '所有随身包袋都必须付费寄存',
              '储物柜已满，请把包寄存在前台',
              '双肩包可以直接背进所有展厅',
            ],
            suggestedResponses: [
              {
                en: 'Got it, do the lockers need a coin?',
                zh: '明白了，储物柜需要投币吗？',
              },
              {
                en: 'Thanks, I will drop my backpack off right now.',
                zh: '谢谢，我这就去把双肩包存了。',
              },
            ],
          },
          {
            meaningZh: '主大厅可以拍照但禁用闪光灯和三脚架',
            usageNote: '确认拍照限制后，进馆前先关掉手机闪光灯并收好支架，遇到特展厅再留意门口标志。',
            variants: [
              {
                text: 'Photos are fine in the main hall, just no flash and no tripods.',
                style: 'standard',
              },
              {
                text: 'Feel free to snap pictures in the main area—just keep the flash off and skip the tripod.',
                style: 'casual',
              },
              {
                text: 'Camera use is welcome inside the central gallery, provided you disable bright lights and leave stands behind.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '全馆所有区域都禁止拍照录像',
              '展厅内拍照需要额外购买摄影许可',
              '只有特展厅允许使用手机拍照',
            ],
            suggestedResponses: [
              {
                en: 'Understood, I will turn off my flash.',
                zh: '明白，我会关掉闪光灯的。',
              },
              {
                en: 'Got it, thanks for letting me know.',
                zh: '明白了，谢谢提醒。',
              },
            ],
          },
        ],
        dialogue: {
          setting: '你在海外一座知名艺术博物馆售票窗口，准备买两张门票、询问是否包含特展、租借中文语音导览并了解存包和拍照规定。',
          turns: [
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Hello! Welcome to the City Art Museum. How can I help you?',
              chinese: '你好！欢迎来到城市艺术博物馆。请问有什么可以帮您？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, two adult tickets, please. Does general admission include the special exhibition?',
              chinese: '你好，请给我两张成人票。请问普通门票包含特展吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'General admission is 18 dollars, and adding the special exhibition is 8 dollars more per person. The next available entry slot for it is at 2:30 p.m.',
              chinese: '普通票 18 美元，加看特展每人多 8 美元。特展下一场可入场时段是下午 2 点半。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: '2:30 works great—let us include the special exhibition. Do you also have an audio guide in Chinese?',
              chinese: '2 点半很合适，那就加上特展吧。请问你们有中文语音导览吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Yes! Audio guides are five dollars each and you can pick them up right past security.',
              chinese: '有的！语音导览每台 5 美元，过了安检就可以领取。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Let us add two audio guides too. Can I pay by card?',
              chinese: '那再加两台语音导览吧。可以刷卡吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Sure, just tap right here. Here are your tickets and audio guide vouchers.',
              chinese: '可以，直接感应这里就行。这是您的门票和导览领取券。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Thanks! Do I need to check my backpack, and is photography allowed inside?',
              chinese: '谢谢！请问我的双肩包需要寄存吗，另外里面允许拍照吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Yes, large backpacks have to go in the free lockers over on your left. Photos are fine in the main hall, just no flash and no tripods.',
              chinese: '是的，大双肩包请存到左手边的免费储物柜。主展厅可以拍照，只是不要开闪光灯和用三脚架。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it. And what time do you close today?',
              chinese: '明白了。请问今天几点闭馆？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'We are open until 6 p.m., with last entry at 5:15. Enjoy your visit!',
              chinese: '我们开放到下午 6 点，5 点 15 停止入场。祝您参观愉快！',
            },
          ],
        },
      },
    },
    {
      title: '地铁与公交买票、交通卡与站台方向',
      summary: '购买城市交通卡或一日通票、给卡片充值、确认进站刷卡方式与地铁换乘方向',
      sortOrder: 2,
      previewExpressions: [
        'Which transit pass makes the most sense for three days?',
        'Can I just tap my credit card at the gate?',
        'Which line goes to the city center?',
        'Transfer to the Green Line at Central Station.',
      ],
      communicationTask: {
        goalDescription: '在地铁站服务窗口买对合适的交通卡或车票，并问清乘车线路、方向和换乘站',
        successCriteria: '能根据停留天数咨询交通卡/单程票，听懂线路颜色、终点站方向与换乘指引',
      },
      material: {
        lessonOverview: '第一次坐海外地铁，最懵的往往是该买单程票、一日通票还是直接刷银行卡，以及看不明白站台方向。本课整理了高频开口表达与 4 类站务员常见指引，帮你一次打通买卡、充值、查线路与换乘。',
        groups: [
          {
            title: '买交通卡、通票与充值',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Which transit pass makes the most sense for three days?',
                meaningZh: '待三天的话买哪种交通通票最划算？',
                usageNote: 'makes the most sense 表示“最合理、最划算”，让工作人员帮你直接推荐，不用自己研究复杂票价表。',
                exampleEn: 'We are here until Thursday—which transit pass makes the most sense for three days?',
                exampleZh: '我们待到周四，请问三天买哪种交通卡最划算？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Can I just tap my credit card or phone at the gate?',
                meaningZh: '我可以直接在闸机口刷信用卡或手机吗？',
                usageNote: '现在伦敦、纽约、悉尼、新加坡等很多城市都支持 contactless（直接感应刷卡/Apple Pay），不用另外买实体卡。',
                exampleEn: 'Do I need a metro card, or can I just tap my phone at the gate?',
                exampleZh: '我需要买地铁卡吗，还是直接在闸机刷手机就行？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could I top up this card with twenty dollars?',
                meaningZh: '可以帮我往这张卡里充 20 美元吗？',
                usageNote: 'top up 是“给交通卡/手机充值”最地道的词组（北美也常说 add money to / reload）。',
                exampleEn: 'Hi, could I top up this transit card with twenty dollars, please?',
                exampleZh: '你好，可以帮这张交通卡充值 20 美元吗？',
              },
            ],
          },
          {
            title: '确认线路、站台与方向',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Which line should I take to get to Old Town?',
                meaningZh: '去老城区我应该坐哪条线？',
                usageNote: '问地铁线路最稳妥的万能句，直接替换目的地名即可。',
                exampleEn: 'Excuse me, which line should I take to get to the central museum?',
                exampleZh: '不好意思，请问去中心博物馆应该坐哪条线？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Does this train go toward the harbor?',
                meaningZh: '这趟列车是开往港口方向的吗？',
                usageNote: '站台最怕坐反方向！toward（朝向）非常好用，上车前抓旁边乘客或站务员快速确认一句。',
                exampleEn: 'Quick check—does this train go toward the harbor?',
                exampleZh: '快速确认一下，这趟车是往港口方向开的吗？',
              },
            ],
          },
          {
            title: '换乘与确认下车站',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do I need to transfer anywhere?',
                meaningZh: '中途需要换乘吗？',
                usageNote: 'transfer 是“换乘”（英式也常说 change lines）。如果不用换，对方会说 No, it is direct（直达）。',
                exampleEn: 'Can I stay on the Blue Line, or do I need to transfer anywhere?',
                exampleZh: '我一直坐蓝线就行，还是中途需要换乘？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'How many stops is it from here?',
                meaningZh: '从这里坐过去还有几站？',
                usageNote: '上车前或车厢里快速确认站数，配合线路图默数就不怕听漏报站坐过头。',
                exampleEn: 'Excuse me, how many stops is it from here to Central Station?',
                exampleZh: '不好意思，从这里到中央站还有几站？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Remember to tap out when we exit, right?',
                meaningZh: '出站的时候也记得刷卡，对吧？',
                usageNote: '有的地铁按里程计费必须出站再刷一次（tap out），忘记刷会被扣全程最高票价；有的（如纽约）只进站刷一次。',
                exampleEn: 'Just to be sure—do we need to tap out when we exit?',
                exampleZh: '确认一下，我们出站的时候也需要刷卡吗？',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '72小时通票同时包含地铁和市内公交',
            usageNote: '听清适用范围后，可顺便确认从首次刷卡计时还是按自然日算，以及是否包含机场快线。',
            variants: [
              {
                text: 'A 72-hour pass covers both the subway and local buses.',
                style: 'standard',
              },
              {
                text: 'The three-day card gets you on the metro and city buses.',
                style: 'casual',
              },
              {
                text: 'With a three-day travel ticket, underground trains and neighborhood shuttles are included.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '通票仅限乘坐地铁，公交需另买票',
              '这张通票必须当天用完，不可跨天',
              '三日通票已经包含机场特快列车',
            ],
            suggestedResponses: [
              {
                en: 'That sounds great—let us get two 72-hour passes, please.',
                zh: '听起来不错，请给我们来两张72小时通票。',
              },
              {
                en: 'Does it start from the first time I tap it?',
                zh: '它是从我第一次刷卡开始计时的吗？',
              },
            ],
          },
          {
            meaningZh: '坐蓝线往北方向坐四站',
            usageNote: '听清线路颜色、行驶方向和站数，上车后对照车厢线路图默数四站准备下车。',
            variants: [
              {
                text: 'Take the Blue Line northbound for four stops.',
                style: 'standard',
              },
              {
                text: 'Hop on the northbound Blue Line and ride it four stations.',
                style: 'casual',
              },
              {
                text: 'Board the blue train heading north and get off after four stations.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '坐蓝线往南方向坐到终点站',
              '蓝线今天停运，需要改乘接驳公交',
              '坐四站后不用下车，直接继续往前坐',
            ],
            suggestedResponses: [
              {
                en: 'Blue Line northbound, four stops—got it, thanks!',
                zh: '蓝线往北坐四站，明白了，谢谢！',
              },
              {
                en: 'Which platform is the northbound Blue Line on?',
                zh: '请问蓝线北行在几号站台？',
              },
            ],
          },
          {
            meaningZh: '走错站台了，需要去铁轨对面那个站台',
            usageNote: '别急着上眼前这班车，按站内通道、扶梯或天桥标识走到对面站台再核对方向牌。',
            variants: [
              {
                text: 'You are on the wrong platform—you need the one across the tracks.',
                style: 'standard',
              },
              {
                text: 'Oops, wrong side—head over to the platform on the other side.',
                style: 'casual',
              },
              {
                text: 'This boarding area goes the opposite way; cross the footbridge to the facing bay.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '这个站台正在维修，请改去地面坐公交',
              '刚才那班车已经开走了，原地等下一班',
              '您站对了站台，只是需要往前走到车头',
            ],
            suggestedResponses: [
              {
                en: 'Good thing I asked—thank you so much!',
                zh: '幸好问了一句，太感谢了！',
              },
              {
                en: 'Do I take the stairs down to cross over?',
                zh: '我需要下楼梯才能走到对面吗？',
              },
            ],
          },
          {
            meaningZh: '在中央站换乘绿线，跟着绿色标志走',
            usageNote: '下车后别出闸机，直接抬头寻找绿色换乘指示牌，顺着箭头走就能到绿线站台。',
            variants: [
              {
                text: 'Transfer to the Green Line at Central Station—just follow the green signs.',
                style: 'standard',
              },
              {
                text: 'Switch to the Green Line at Central and stick to the green arrows.',
                style: 'casual',
              },
              {
                text: 'Switch onto the green route at Central by watching for the matching directional boards.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '绿线需要在中央站先出站重新买票',
              '坐到中央站就是终点，不用再换乘',
              '换乘通道临时关闭，要从地面绕行',
            ],
            suggestedResponses: [
              {
                en: 'Transfer at Central and follow the green signs—super clear, thanks!',
                zh: '在中央站换乘并跟着绿色标志走，很清楚，谢谢！',
              },
              {
                en: 'Is the transfer inside the fare gates?',
                zh: '换乘是在闸机里面直接走吗？',
              },
            ],
          },
        ],
        dialogue: {
          setting: '你在海外城市地铁站服务台，询问停留三天买什么交通卡划算，并确认去老城区的线路、换乘站及进出站刷卡规则。',
          turns: [
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, we are visiting for three days. Which transit pass makes the most sense for us?',
              chinese: '你好，我们在这里玩三天，买哪种交通通票最划算？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'I would recommend the 72-hour pass—it is 24 dollars and covers both the subway and local buses.',
              chinese: '推荐 72 小时通票，24 美元，地铁和市内公交都可以坐。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Sounds great! Or can I just tap my credit card or phone at the gate?',
              chinese: '听起来不错！或者我可以直接在闸机刷信用卡或手机吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'You can tap your phone for single rides, which are 3 dollars each—so if you ride more than three times a day, the pass saves money.',
              chinese: '刷手机单程每次 3 美元，所以如果每天坐超过三次，买通票更省钱。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Let us get two 72-hour passes, please. Also, do we need to tap out when we exit?',
              chinese: '那给我们来两张 72 小时通票吧。另外出站的时候需要再刷一次卡吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Yes, always tap in and tap out on the subway—on buses you only tap when you board.',
              chinese: '是的，地铁进出站都要刷卡，公交车只需要上车刷一次。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it! Which line should I take to get to Old Town, and do I need to transfer anywhere?',
              chinese: '明白了！去老城区我该坐哪条线，中途需要换乘吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Take the Blue Line northbound for four stops, then transfer to the Green Line at Central Station—just follow the green signs.',
              chinese: '坐蓝线北行四站，然后在中央站换乘绿线，跟着绿色指示牌走就行。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'And is the northbound train on platform 1?',
              chinese: '请问北行列车是在 1 号站台吗？',
            },
            {
              speaker: 'Staff',
              isLearner: false,
              english: 'Actually platform 1 is southbound—go down the escalator to platform 2 across the tracks.',
              chinese: '1 号站台是南行，您下扶梯去铁轨对面的 2 号站台。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Good thing I asked! Thank you so much.',
              chinese: '幸好问了一句！非常感谢。',
            },
          ],
        },
      },
    },
    {
      title: '火车购票、选座与应对晚点换乘',
      summary: '购买单程/往返火车票、确认检票与上车站台、表达靠窗/行李位需求及处理晚点改签',
      sortOrder: 3,
      previewExpressions: [
        'A round-trip ticket to Oxford, please.',
        'Is this a direct train, or do I need to change?',
        'Which platform does the 10:15 train leave from?',
        'My train is delayed—can I take the next one with this ticket?',
      ],
      communicationTask: {
        goalDescription: '在火车站窗口买好车票、确认直达或换乘与站台信息，并能在列车晚点时咨询改乘方案',
        successCriteria: '准确区分单程/往返票与自由席/指定席，听懂站台、车厢与晚点改签说明',
      },
      material: {
        lessonOverview: '欧洲和日本城际旅行几乎离不开火车。本课围绕买单程/往返票、问是不是直达车、确认站台和打票规则，以及应对晚点改乘，整理了高频开口表达与 4 类车站常见回应。',
        groups: [
          {
            title: '买票、往返与座位偏好',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'phrase',
                english: 'One round-trip ticket to Oxford, please.',
                meaningZh: '请给我一张去牛津的往返票。',
                usageNote: '美式用 one-way（单程）/ round-trip（往返）；英式常用 single（单程）/ return（往返），售票员两种都能听懂。',
                exampleEn: 'Hi, I would like one round-trip ticket to Oxford for today, please.',
                exampleZh: '你好，我要买一张今天去牛津的往返车票。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is this a direct train, or do I need to change?',
                meaningZh: '这是直达列车吗，还是中途需要换车？',
                usageNote: '问清楚有没有中途换乘以及留了多少分钟换乘时间，拖着大箱子时尤其重要。',
                exampleEn: 'Does the 10:15 go straight there—is it a direct train, or do I need to change?',
                exampleZh: '10 点 15 这班是直达的吗，还是中途要换车？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do I need a seat reservation, or is it open seating?',
                meaningZh: '这趟车需要指定座位，还是随便坐（自由席）？',
                usageNote: 'open seating / unreserved 表示不固定座位；如果要选座可顺便说 A window seat, please.（靠窗位）。',
                exampleEn: 'Do I need a seat reservation for this train, or is it open seating?',
                exampleZh: '这趟火车需要预订座位吗，还是上车自由入座？',
              },
            ],
          },
          {
            title: '站台、打票与上车核对',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Which platform does the 10:15 train leave from?',
                meaningZh: '10 点 15 分的火车从几号站台发车？',
                usageNote: '欧洲大站常在发车前 10–15 分钟才在大屏公布站台号（platform / track），提前问清最保险。',
                exampleEn: 'Excuse me, which platform does the 10:15 train to Oxford leave from?',
                exampleZh: '不好意思，10 点 15 开往牛津的火车从几号站台出发？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Does this train stop at Oxford?',
                meaningZh: '这趟火车停靠牛津站吗？',
                usageNote: '上车前在车门边向乘务员或乘客做最后确认，避免误乘同站台但不停该站的快车。',
                exampleEn: 'Excuse me, quick check—does this train stop at Oxford?',
                exampleZh: '不好意思，快速确认一下，这趟车停牛津站吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do I need to validate this paper ticket before boarding?',
                meaningZh: '上车前需要先把这张纸质票打孔/验票吗？',
                usageNote: '在意大利、法国、德国等地，很多未指定班次的纸质火车票上车前必须在站台小机器上 validate（打时间戳），否则会被当逃票罚款！',
                exampleEn: 'Just to be safe—do I need to validate this ticket before boarding?',
                exampleZh: '保险起见问一下，这张票上车前需要先打票验证吗？',
              },
            ],
          },
          {
            title: '应对晚点与改乘下一班',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Can I take the next train with this same ticket?',
                meaningZh: '我可以凭同一张票改坐下一班车吗？',
                usageNote: '遇到晚点或错过原定班次时必问这句，灵活票（flexible/off-peak）通常可以直接坐下一班。',
                exampleEn: 'Since it is delayed, can I take the next train with this same ticket?',
                exampleZh: '既然晚点了，我能用同一张票坐下一班车吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Excuse me, I think this might be my reserved seat.',
                meaningZh: '不好意思，这个好像是我预订的座位。',
                usageNote: '上车发现别人坐了自己的指定席时，用 I think this might be... 配合出示车票，礼貌又不尴尬。',
                exampleEn: 'Excuse me, I think 14A might be my reserved seat—let me double-check my car number.',
                exampleZh: '不好意思，14A 好像是我订的座位——我再核对一下车厢号。',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '这是直达列车，车程大约一小时',
            usageNote: '确认不用换乘且耗时符合安排后，接着确认选座要求、票价或发车站台即可。',
            variants: [
              {
                text: 'It is a direct train, and the journey takes about an hour.',
                style: 'standard',
              },
              {
                text: 'Yep, goes straight through—takes around sixty minutes.',
                style: 'casual',
              },
              {
                text: 'No transfers needed; you will arrive roughly sixty minutes after departure.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '中途必须换乘一次，全程约两小时',
              '今天没有直达车，只能改坐长途巴士',
              '这班车已经满员，要等一小时后那班',
            ],
            suggestedResponses: [
              {
                en: 'Great, I will take that one, please.',
                zh: '太好了，那我就买这班吧。',
              },
              {
                en: 'Perfect—do I need a seat reservation for it?',
                zh: '太好了，这班车需要提前订座吗？',
              },
            ],
          },
          {
            meaningZh: '站台号会在发车前十分钟左右在大屏公布',
            usageNote: '听到还没公布站台不要慌，先在候车大厅能看到出发大屏的位置等，盯紧车次号和目的地。',
            variants: [
              {
                text: 'The platform will be announced on the departure board about ten minutes before.',
                style: 'standard',
              },
              {
                text: 'Keep an eye on the screens—they usually post the track ten minutes out.',
                style: 'casual',
              },
              {
                text: 'Track numbers appear on the overhead schedule shortly prior to boarding.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '该车次临时取消，请到窗口办理退票',
              '发车前十分钟会关闭检票闸机',
              '所有城际列车固定从十号站台发车',
            ],
            suggestedResponses: [
              {
                en: 'Got it, I will watch the departure board.',
                zh: '明白了，我会盯着出发大屏看的。',
              },
              {
                en: 'Thanks! Do I need to validate my ticket before going through?',
                zh: '谢谢！进站前需要先把车票打孔验证吗？',
              },
            ],
          },
          {
            meaningZh: '10点15分的列车晚点约二十分钟',
            usageNote: '听到晚点通知时，先确认是否影响后续衔接，并询问能不能凭原票改坐更早发车的其他班次。',
            variants: [
              {
                text: 'The 10:15 service is delayed by about twenty minutes.',
                style: 'standard',
              },
              {
                text: 'Heads up—the 10:15 train is running around twenty minutes behind.',
                style: 'casual',
              },
              {
                text: 'Expect a hold-up; the quarter-past-ten train is pushed back around twenty minutes.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '10点15分的列车已提前二十分钟发车',
              '10点15分的班次因故障已经取消',
              '您的车票过期了，需要补差价换票',
            ],
            suggestedResponses: [
              {
                en: 'Oh, thanks for the heads-up! Can I take an earlier train with this ticket?',
                zh: '哦，谢谢提醒！我可以凭这张票改坐更早的一班吗？',
              },
              {
                en: 'No problem, will it still leave from the same platform?',
                zh: '没关系，它还是在原来的站台发车吗？',
              },
            ],
          },
          {
            meaningZh: '您的车票今天任意非高峰班次都有效',
            usageNote: '确认车票灵活可用后，挑一班正点且时间合适的非高峰车次上车，留意避开被预订的座位。',
            variants: [
              {
                text: 'Yes, your ticket is valid on any off-peak train today.',
                style: 'standard',
              },
              {
                text: 'Sure, you can hop on whichever off-peak train works for you today.',
                style: 'casual',
              },
              {
                text: 'Feel free to board a later non-rush-hour departure without buying a new pass.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '这张票仅限原定车次，改签需要手续费',
              '非高峰票今天已经停止使用，请补全价',
              '您可以免费升级到头等车厢乘坐',
            ],
            suggestedResponses: [
              {
                en: 'That is a relief! Which train leaves next?',
                zh: '那就放心了！请问下一班车几点发？',
              },
              {
                en: 'Awesome, I will catch the 10:25 train instead.',
                zh: '太棒了，那我改坐10点25那班。',
              },
            ],
          },
        ],
        dialogue: {
          setting: '你在火车站售票处买去周边小城的当日往返票，确认是否直达、需不需要订座与打票，恰好得知原定班次晚点，于是确认改坐其他班次的规则。',
          turns: [
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, one round-trip ticket to Oxford for today, please.',
              chinese: '你好，请给我一张今天去牛津的往返车票。',
            },
            {
              speaker: 'Ticket Agent',
              isLearner: false,
              english: 'Sure! Since it is after 9:30, you can get an off-peak day return for 28 pounds.',
              chinese: '好的！因为已经过 9 点半了，您可以买 28 英镑的非高峰当日往返票。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'That sounds great. Is the 10:15 a direct train, or do I need to change?',
              chinese: '太好了。请问 10 点 15 那班是直达车吗，还是中途需要换乘？',
            },
            {
              speaker: 'Ticket Agent',
              isLearner: false,
              english: 'It is a direct train, and the journey takes about an hour. Just a heads-up, the 10:15 service is delayed by about twenty minutes.',
              chinese: '是直达车，车程大约一小时。不过提醒一下，10 点 15 这班目前晚点了大约二十分钟。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Oh, good to know! Can I take the next train with this same ticket if another one leaves sooner?',
              chinese: '哦，谢谢提醒！如果有更早发车的班次，我可以凭这张票坐下一班吗？',
            },
            {
              speaker: 'Ticket Agent',
              isLearner: false,
              english: 'Yes, your ticket is valid on any off-peak train today, and there is a 10:25 train running on time.',
              chinese: '可以，您的票今天任意非高峰车次都有效，10 点 25 有一班目前正点运行。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Awesome! Do I need a seat reservation, or is it open seating?',
              chinese: '太棒了！需要指定座位吗，还是自由入座？',
            },
            {
              speaker: 'Ticket Agent',
              isLearner: false,
              english: 'It is open seating in coaches C through F—just avoid seats with a red reserved light above them.',
              chinese: 'C 到 F 车厢是自由席，只要避开头顶亮着红色已预订灯的座位就行。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it. Which platform does the 10:25 train leave from, and do I need to validate this paper ticket?',
              chinese: '明白了。10 点 25 这班从几号站台发车？还有这张纸质票需要先打票吗？',
            },
            {
              speaker: 'Ticket Agent',
              isLearner: false,
              english: 'No validation needed—just scan the barcode at the gate. The platform will be announced on the departure board about ten minutes before.',
              chinese: '不需要打票，闸机扫条码就行。站台号会在发车前十分钟左右在大屏公布。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Super clear—thank you so much for your help!',
              chinese: '说得太清楚了，非常感谢您的帮忙！',
            },
          ],
        },
      },
    },
    {
      title: '街头问路、确认路线与打车沟通',
      summary: '礼貌向路人问路、听懂路口转向与地标指引、向出租车司机报地址并沟通下车点与车费',
      sortOrder: 4,
      previewExpressions: [
        'Excuse me, am I heading the right way to the train station?',
        'Go straight for two blocks, then turn left at the traffic light.',
        'Could you take me to this address, please?',
        'You can drop me off right by the corner.',
      ],
      communicationTask: {
        goalDescription: '在街头用手机地图配合英语问清步行路线，并能顺畅与出租车司机沟通目的地、车程与下车点',
        successCriteria: '听懂直行、拐弯、红绿灯与地标指路表达，准确告知司机地址、付款方式和下车位置',
      },
      material: {
        lessonOverview: '手机导航偶尔飘移、或者提着行李打车怕沟通不清下车点，这时几句简短精准的问路与打车英语能立刻让你从容很多。本课汇总高频街头问路与打车开口表达，以及 4 类路人与司机常见回应。',
        groups: [
          {
            title: '街头礼貌问路与核对方向',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Excuse me, am I heading the right way to Central Station?',
                meaningZh: '不好意思，我去中央车站往这边走对吗？',
                usageNote: '导航拿不准方向时，比 Where is... 更省时间，路人只需回答方向对不对就行。',
                exampleEn: 'Excuse me, my map is acting up—am I heading the right way to Central Station?',
                exampleZh: '不好意思，我地图有点飘——去中央车站往这边走对吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'How far is it on foot from here?',
                meaningZh: '从这里走过去大概要多远？',
                usageNote: 'on foot 表示“步行”，也可直接问 Is it far to walk from here?，帮你决定走路还是打车。',
                exampleEn: 'Thanks! Roughly how far is it on foot from here?',
                exampleZh: '谢谢！大概从这儿走过去要多久？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could you point me toward the nearest taxi stand?',
                meaningZh: '请问能给我指一下最近的出租车候客点吗？',
                usageNote: '在欧洲或日本很多街头不能随便扬招，去正规 taxi stand（出租车候客站）排队打车最省心。',
                exampleEn: 'Since it is raining, could you point me toward the nearest taxi stand?',
                exampleZh: '既然下雨了，能告诉我最近的出租车候客点怎么走吗？',
              },
            ],
          },
          {
            title: '打车报地址与确认支付',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Hi, could you take me to this address, please?',
                meaningZh: '你好，可以送我去这个地址吗？',
                usageNote: '上车把手机屏幕上的英文地址给司机看，配合这句话最稳妥，完全不怕地名读音不准。',
                exampleEn: 'Hi, could you take me to Harbor View Hotel? Here is the address on my phone.',
                exampleZh: '你好，可以送我去 Harbor View 酒店吗？手机上有详细地址。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do you accept credit cards, or is it cash only?',
                meaningZh: '请问您支持刷卡吗，还是只收现金？',
                usageNote: '打正规出租车上车前先问清楚最稳妥，避免到了目的地发现刷卡机坏了又没带够现金。',
                exampleEn: 'Before we head out, do you accept credit cards, or is it cash only?',
                exampleZh: '出发前问一下，可以刷卡吗，还是只收现金？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could we put the suitcase in the trunk?',
                meaningZh: '可以把行李箱放进后备箱吗？',
                usageNote: '美式后备箱叫 trunk，英式叫 boot。提着大箱子上车时很常用。',
                exampleEn: 'I have one big suitcase—could we put it in the trunk?',
                exampleZh: '我有一个大行李箱，可以放后备箱吗？',
              },
            ],
          },
          {
            title: '沟通下车点与拿收据',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'You can drop me off right by the corner up ahead.',
                meaningZh: '您可以在前面拐角那里让我下车就行。',
                usageNote: 'drop someone off 是“让某人下车”，比 stop the car 更地道自然；门口堵车时说这句特别实用。',
                exampleEn: 'Right by the main entrance—or you can drop me off right by the corner if it is easier.',
                exampleZh: '停在正门就行，或者如果不方便，在前面拐角放我下车也可以。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could I get a receipt, please? Thank you for the ride!',
                meaningZh: '可以给我一张收据吗？谢谢送我过来！',
                usageNote: '需要报销时要 receipt；下车顺口说 Thank you for the ride!（谢谢这趟车）非常地道，也别忘了检查后备箱行李。',
                exampleEn: 'Keep the change—and could I get a receipt, please? Thank you for the ride!',
                exampleZh: '零钱不用找了，能给我张收据吗？谢谢送我过来！',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '直走两个街区，然后在红绿灯处左转',
            usageNote: '听完路线后简短复述一遍关键动作确认无误，然后顺口问一下步行大概要多久。',
            variants: [
              {
                text: 'Go straight for two blocks, then turn left at the traffic light.',
                style: 'standard',
              },
              {
                text: 'Keep going two blocks ahead and make a left at the light.',
                style: 'casual',
              },
              {
                text: 'Walk ahead past a couple of intersections, then take a left beside the crossing signal.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '您走反了，需要掉头往回走两个街区',
              '前方修路封道，必须绕到后面小巷',
              '过马路后直接右转就能看到入口',
            ],
            suggestedResponses: [
              {
                en: 'Straight two blocks and left at the light—got it, thanks!',
                zh: '直走两个街区在红绿灯左转，明白了，谢谢！',
              },
              {
                en: 'Thanks so much! Roughly how long does it take on foot?',
                zh: '非常感谢！步行大概需要多久？',
              },
            ],
          },
          {
            meaningZh: '拐角有家大咖啡店，很显眼绝不会错过',
            usageNote: '记住对方提到的显眼地标名称与方位，走到附近时直接找这个地标比盯地图更快。',
            variants: [
              {
                text: 'You will see a big coffee shop on the corner—you cannot miss it.',
                style: 'standard',
              },
              {
                text: 'There is a huge cafe right on the corner—super easy to spot.',
                style: 'casual',
              },
              {
                text: 'Look out for a prominent espresso bar sitting at the junction; it stands right out.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '拐角那家咖啡店已经关门搬走了',
              '入口藏在小巷深处，不太容易找到',
              '建议在咖啡店门口等公交车过去',
            ],
            suggestedResponses: [
              {
                en: 'Awesome, I will look out for the coffee shop. Thanks!',
                zh: '太好了，我会留意那家咖啡店的。谢谢！',
              },
              {
                en: 'Is the entrance right next to the coffee shop?',
                zh: '入口就在那家咖啡店旁边吗？',
              },
            ],
          },
          {
            meaningZh: '可以刷卡，现在路上有点堵大概要二十分钟',
            usageNote: '确认能刷卡并了解预计车程后，如果不赶时间就礼貌回应没关系，赶时间再询问能否走快一点的路。',
            variants: [
              {
                text: 'Cards are totally fine. Traffic is a bit heavy, so it might take about twenty minutes.',
                style: 'standard',
              },
              {
                text: 'Card works great. Roads are kinda backed up, so probably twenty minutes.',
                style: 'casual',
              },
              {
                text: 'Electronic payment is welcome, though road congestion will stretch the ride to around twenty minutes.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '刷卡机坏了，这趟车只能付现金',
              '现在一路畅通，五分钟左右就能到达',
              '堵车太严重，司机建议您改乘地铁',
            ],
            suggestedResponses: [
              {
                en: 'No problem at all, thanks for letting me know.',
                zh: '完全没问题，谢谢告知。',
              },
              {
                en: 'That is fine—I am not in a rush.',
                zh: '没关系的，我不赶时间。',
              },
            ],
          },
          {
            meaningZh: '目的地到了，车费一共18美元50美分',
            usageNote: '核对金额后拿出卡片或现金结账，如需报销记得要收据，下车前别忘了后备箱里的行李。',
            variants: [
              {
                text: 'Here we are! That comes to 18 dollars and 50 cents.',
                style: 'standard',
              },
              {
                text: 'All set, we made it—total is eighteen-fifty.',
                style: 'casual',
              },
              {
                text: 'We have reached your stop, and the meter shows eighteen and a half bucks.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '前方禁止停车，需要往前多开两个路口',
              '计价器故障，这趟车统一收三十美元',
              '您给的卡刷不过，请换另一张卡试试',
            ],
            suggestedResponses: [
              {
                en: 'Here is my card. Could I get a receipt, please?',
                zh: '这是我的卡，可以给我一张收据吗？',
              },
              {
                en: 'Thanks for the ride! Could you pop the trunk for my suitcase?',
                zh: '谢谢送我过来！能帮我开一下后备箱拿行李吗？',
              },
            ],
          },
        ],
        dialogue: {
          setting: '傍晚下起小雨，你先在路口问路人离车站多远，决定改打出租车回酒店，上车确认刷卡、放行李并在酒店附近顺利下车。',
          turns: [
            {
              speaker: 'You',
              isLearner: true,
              english: 'Excuse me, am I heading the right way to Harbor View Hotel? How far is it on foot from here?',
              chinese: '不好意思，我去 Harbor View 酒店往这边走对吗？走路大概多远？',
            },
            {
              speaker: 'Local',
              isLearner: false,
              english: 'Yes, go straight for two blocks, then turn left at the traffic light—it is about a twenty-minute walk.',
              chinese: '对的，直走两个街区在红绿灯左转，走路大概要二十分钟。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it, thanks so much! Since it is raining, I might grab a cab instead.',
              chinese: '明白了，非常感谢！既然下雨了，我还是打辆出租车吧。',
            },
            {
              speaker: 'Taxi Driver',
              isLearner: false,
              english: 'Evening! Where are we heading tonight?',
              chinese: '晚上好！今晚去哪儿？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, could you take me to this address, please? And could we put my suitcase in the trunk?',
              chinese: '你好，可以送我去这个地址吗？另外能把我的行李箱放后备箱吗？',
            },
            {
              speaker: 'Taxi Driver',
              isLearner: false,
              english: 'Sure thing, let me pop the trunk for you. Harbor View Hotel, right?',
              chinese: '没问题，我帮你打开后备箱。是 Harbor View 酒店对吧？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Yes! Quick question—do you accept credit cards, or is it cash only?',
              chinese: '是的！顺便问一下，可以刷卡吗，还是只收现金？',
            },
            {
              speaker: 'Taxi Driver',
              isLearner: false,
              english: 'Cards are totally fine. Traffic is a bit heavy with the rain, so it might take about fifteen minutes.',
              chinese: '刷卡完全没问题。下雨有点堵车，大概需要十五分钟。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'No problem at all. Oh, the hotel entrance looks busy—you can drop me off right by the corner up ahead.',
              chinese: '没关系。哦，酒店门口看着挺堵的，您在前面拐角让我下车就行。',
            },
            {
              speaker: 'Taxi Driver',
              isLearner: false,
              english: 'You got it! Here we are—that comes to 18 dollars and 50 cents.',
              chinese: '好嘞！到啦——一共 18 美元 50 美分。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Here is my card. Could I get a receipt, please? Thank you for the ride!',
              chinese: '这是我的卡。可以给我一张收据吗？谢谢送我过来！',
            },
          ],
        },
      },
    },
  ],
};
