import { ScenarioPresetBundle } from './types';

export const HOTEL_CHECKIN_PRESET: ScenarioPresetBundle = {
  presetCode: 'hotel_checkin',
  title: '酒店入住',
  defaultInput: '海外酒店办理入住、询问设施、处理房间问题与退房沟通',
  category: '日常出行',
  scenarioTitle: '海外酒店入住与沟通全流程',
  assumptions: [
    '默认按实用入门（beginner）水平预置完整课程与教材，打开即学',
    '覆盖国际连锁及精品酒店前台入住、询问设施早餐、处理房间小故障与退房寄存的核心流程',
    '如需针对特定住宿类型或更高难度定制，可随时点击右上角“重新生成”',
  ],
  lessons: [
    {
      title: '前台办理入住与房型偏好',
      summary: '报预订姓名、核对护照与押金预授权、礼貌询问提前入住或安静高楼层房间',
      sortOrder: 1,
      previewExpressions: [
        'Hi, I have a reservation under Wang.',
        'May I see your passport and a credit card for incidentals?',
        'Is it possible to get a quiet room on a higher floor?',
        'Could we check in a little early?',
      ],
      communicationTask: {
        goalDescription: '在酒店前台顺利完成身份与订单核验、听懂押金预授权说明，并礼貌提出房间偏好',
        successCriteria: '清楚说明预订信息、理解前台关于护照、押金和房卡的说明，并能自然询问提前入住或楼层要求',
      },
      material: {
        lessonOverview: '长途飞行刚落地酒店前台最怕听不懂“押金预授权”或“房型还没收拾好”。本课帮你掌握前台入住登记、核对订单、询问提前入住与安静房间的高频表达，并听懂前台关于护照、押金和刷卡乘梯的常见说明。',
        groups: [
          {
            title: '报预订与身份核验',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Hi, I would like to check in. I have a reservation under Wang.',
                meaningZh: '你好，我想办理入住，预订人姓王。',
                usageNote: 'under + 姓氏 表示“在谁的名下预订”，非常地道。注意别说 I have a book（中式错误），要用 reservation 或 booking。',
                exampleEn: 'Good afternoon! I would like to check in—I have a reservation under Wang.',
                exampleZh: '下午好！我想办理入住，预订在王先生/女士名下。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Here is my passport and confirmation email.',
                meaningZh: '这是我的护照和预订确认邮件。',
                usageNote: '前台查不到拼写或核对房型时，直接把护照和 confirmation email（或 booking confirmation）一并出示最高效。',
                exampleEn: 'Here is my passport and confirmation email—it should be for three nights.',
                exampleZh: '这是我的护照和预订确认邮件，应该一共订了三晚。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'I already paid online—is the card just for the deposit?',
                meaningZh: '我已经在网上付过房费了，刷卡只是用来做押金吗？',
                usageNote: '已经在平台预付过房费时，用这句礼貌确认非常安心，deposit 指押金/预授权。',
                exampleEn: 'Quick question—I already paid online, so is this card just for the deposit?',
                exampleZh: '顺便确认一下，我已经在网上付过款了，这张卡只是做押金吗？',
              },
            ],
          },
          {
            title: '提前入住与房型偏好沟通',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'I know I am a bit early—is my room ready by any chance?',
                meaningZh: '我知道来得有点早，请问我的房间碰巧准备好了吗？',
                usageNote: 'by any chance（碰巧、万一）让请求听起来格外委婉客气，酒店前台很吃这一套。',
                exampleEn: 'Hi, I know I am a bit early—is my room ready by any chance?',
                exampleZh: '你好，我知道到得有点早，请问房间碰巧收拾好了吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'If possible, could I have a quiet room on a higher floor?',
                meaningZh: '方便的话，可以给我安排一间高楼层的安静房间吗？',
                usageNote: '想要远离电梯或临街噪音非常实用；也可把 higher floor 换成 away from the elevator（离电梯远一点）。',
                exampleEn: 'If possible, could I have a quiet room on a higher floor away from the street?',
                exampleZh: '如果方便的话，能安排一间高楼层、不临街的安静房间吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could we get two room keys, please?',
                meaningZh: '可以给我们两张房卡吗？',
                usageNote: '两人同行或想留一张插电时很常用，口语里 room keys 或 key cards 都可以。',
                exampleEn: 'There are two of us—could we get two room keys, please?',
                exampleZh: '我们一共两个人，可以给两张房卡吗？',
              },
            ],
          },
          {
            title: '领房卡与核对核心信息',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Which way are the elevators?',
                meaningZh: '请问电梯往哪边走？',
                usageNote: '美式常用 elevator，英式常用 lift，前台都能听懂。',
                exampleEn: 'Thanks a lot! Which way are the elevators?',
                exampleZh: '非常感谢！请问电梯往哪边走？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'What time is check-out tomorrow?',
                meaningZh: '请问明天几点退房？',
                usageNote: '入住时顺嘴确认退房时间，避免第二天误点产生额外费用。',
                exampleEn: 'One last thing—what time is check-out on Sunday?',
                exampleZh: '最后问一下，周日几点退房？',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '请出示护照和信用卡做杂费押金',
            usageNote: 'incidentals 指房费外的杂费押金，不是重复扣房费；递出证件并确认是否为预授权即可。',
            variants: [
              {
                text: 'May I see your passport and a credit card for incidentals?',
                style: 'standard',
              },
              {
                text: 'Can I grab your passport and a card for incidentals?',
                style: 'casual',
              },
              {
                text: 'I will need to check your photo ID and swipe a payment method for the security hold.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '请先用现金补齐今晚的房费差价',
              '请填写纸质登记表后再去大堂等叫号',
              '系统里查不到您的预订，需要重新下单',
            ],
            suggestedResponses: [
              {
                en: 'Sure, here you go. Is the card just for the deposit?',
                zh: '好的，给您。这张卡只是用来做押金吗？',
              },
              {
                en: 'Of course, here is my passport and credit card.',
                zh: '当然，这是我的护照和信用卡。',
              },
            ],
          },
          {
            meaningZh: '只是临时预授权，退房后会解除',
            usageNote: 'temporary hold 是信用卡预授权冻结，release 表示解除释放，通常退房后 3 到 7 个工作日退回额度。',
            variants: [
              {
                text: 'Yes, it is just a temporary hold that will be released after check-out.',
                style: 'standard',
              },
              {
                text: 'Yep, just a quick hold—it drops off right after you check out.',
                style: 'casual',
              },
              {
                text: 'Nothing is actually charged today; the pending authorization automatically clears once your stay ends.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '这笔费用会立刻扣除且退房后不退还',
              '退房时您需要再去银行柜台申请解冻',
              '这张信用卡无法通过审核，请换一张卡',
            ],
            suggestedResponses: [
              {
                en: 'Got it, sounds good. Thank you for explaining.',
                zh: '明白了，好的，谢谢解释。',
              },
              {
                en: 'Great, that makes sense.',
                zh: '好的，那就放心了。',
              },
            ],
          },
          {
            meaningZh: '入住办妥了，安排在八楼 812 房',
            usageNote: 'You are all set 表示手续已全部办好；注意听清楼层与房号，欧洲部分酒店一楼称作 ground floor。',
            variants: [
              {
                text: 'You are all set in room 812 on the eighth floor.',
                style: 'standard',
              },
              {
                text: 'You are good to go—room 812 up on floor eight.',
                style: 'casual',
              },
              {
                text: 'Everything is finalized, and we have assigned you to suite 812 upstairs.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '您的房间还在打扫，需要大厅等两小时',
              '目前没有大床房，只能换到二楼标间',
              '您的订单尚未确认，需要联系客服处理',
            ],
            suggestedResponses: [
              {
                en: 'Thank you! Which way are the elevators?',
                zh: '谢谢！请问电梯往哪边走？',
              },
              {
                en: 'Awesome, thanks a lot.',
                zh: '太好了，非常感谢。',
              },
            ],
          },
          {
            meaningZh: '进电梯需要先刷房卡才能按楼层',
            usageNote: 'tap 指把房卡贴在感应区轻触一下；国外酒店电梯常需先刷卡才能点亮对应楼层按钮。',
            variants: [
              {
                text: 'You will need to tap your key card in the elevator to select your floor.',
                style: 'standard',
              },
              {
                text: 'Just tap your card inside the elevator before pressing your floor.',
                style: 'casual',
              },
              {
                text: 'For security access, hold the plastic pass against the sensor inside the lift before pushing the button.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '电梯正在维修，今晚只能走安全楼梯',
              '房卡不能进电梯，必须让保安帮您按楼层',
              '房卡只能刷大门，进房间需要输入密码',
            ],
            suggestedResponses: [
              {
                en: 'Got it, thanks for the heads-up!',
                zh: '明白了，谢谢提醒！',
              },
              {
                en: 'Good to know, thank you.',
                zh: '知道了，谢谢。',
              },
            ],
          },
        ],
        dialogue: {
          setting: '下午一点你提着行李抵达海外酒店，比标准入住时间稍早，在前台核对订单、确认预授权并申请高楼层安静房间。',
          turns: [
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Good afternoon! Welcome to Harbor View Hotel. How can I help you today?',
              chinese: '下午好！欢迎来到 Harbor View 酒店。有什么可以帮您？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, I would like to check in. I have a reservation under Wang. I know I am a bit early—is my room ready by any chance?',
              chinese: '你好，我想办理入住，预订在王名下。我知道来得有点早，请问房间碰巧准备好了吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Let me check for you. Yes, we have a king room ready! May I see your passport and a credit card for incidentals?',
              chinese: '我帮您查一下。有的，有一间大床房已经准备好了！请出示护照和一张用于杂费押金的信用卡。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Here you go. I already paid online—is the card just for the deposit?',
              chinese: '给您。我已经在网上付过房费了，这张卡只是做押金吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Yes, it is just a temporary hold of 100 dollars that will be released after check-out.',
              chinese: '是的，只是 100 美元的临时预授权，退房后就会解除。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Sounds good. If possible, could I have a quiet room on a higher floor?',
              chinese: '好的。如果方便的话，可以给我安排一间高楼层的安静房间吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Let me move you up to the eighth floor facing the courtyard—very quiet. Would you like one key or two?',
              chinese: '我帮您调到八楼朝内院的房间，非常安静。请问要一张房卡还是两张？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Could we get two room keys, please? And what time is check-out on Sunday?',
              chinese: '可以给两张房卡吗？另外周日几点退房？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Check-out is at 11 a.m. You are all set in room 812 on the eighth floor. Just tap your key card in the elevator to select your floor.',
              chinese: '退房时间是上午 11 点。您都办好了，在八楼 812 房。进电梯记得先刷房卡再按楼层。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it, thank you! Which way are the elevators?',
              chinese: '明白了，谢谢！请问电梯往哪边走？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Right around the corner to your left. Enjoy your stay!',
              chinese: '左手边拐角就是。祝您入住愉快！',
            },
          ],
        },
      },
    },
    {
      title: '询问酒店设施、早餐、Wi-Fi 与周边',
      summary: '确认早餐是否含在房费里、询问 Wi-Fi 密码、健身房/洗衣房位置及周边交通与餐饮建议',
      sortOrder: 2,
      previewExpressions: [
        'Is breakfast included in my rate?',
        'What is the Wi-Fi password?',
        'Do you have a gym or laundry room on site?',
        'Could you recommend a good spot for dinner nearby?',
      ],
      communicationTask: {
        goalDescription: '向前台清楚询问早餐时间与费用、Wi-Fi 连接方式、酒店设施以及附近生活便利信息',
        successCriteria: '准确听懂时间地点指引，并能围绕早餐、网络和周边推荐展开自然追问',
      },
      material: {
        lessonOverview: '办完入住后，最常折返前台问的无非是“早餐几点在哪里”“Wi-Fi 怎么连”“附近哪有便利店或吃饭的地方”。本课一次覆盖高实用度提问表达与前台常见指引。',
        groups: [
          {
            title: '早餐与 Wi-Fi 连接',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is breakfast included in my rate?',
                meaningZh: '我的房费里包含早餐吗？',
                usageNote: 'rate 在酒店里特指“房费价格”，比 price 更专业地道；也可以简单说 Is breakfast included?',
                exampleEn: 'Excuse me, is breakfast included in my rate, or do I pay separately?',
                exampleZh: '不好意思，请问我的房费里含早餐吗，还是需要另付？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do I need a voucher for breakfast, or just my room number?',
                meaningZh: '吃早餐需要餐券，还是直接报房号就行？',
                usageNote: 'voucher 指早餐券；提前问清楚避免第二天到了餐厅再折回房间拿券。',
                exampleEn: 'Thanks! Do I need a voucher for breakfast, or just my room number?',
                exampleZh: '谢谢！请问吃早餐需要带券，还是报房间号就可以？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'How do I connect to the Wi-Fi?',
                meaningZh: '请问怎么连接酒店的 Wi-Fi？',
                usageNote: '很多酒店 Wi-Fi 不只要密码，还需要输房间号和姓氏，用 How do I connect... 比单问密码更省来回。',
                exampleEn: 'Could you tell me how I connect to the Wi-Fi in the room?',
                exampleZh: '能告诉我房间里的 Wi-Fi 怎么连吗？',
              },
            ],
          },
          {
            title: '酒店内设施与饮用水',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Do you have a self-service laundry room?',
                meaningZh: '酒店里有自助洗衣房吗？',
                usageNote: '长途旅行非常实用。如果只有送洗服务，一般叫 laundry service（收费较高）。',
                exampleEn: 'Do you have a self-service laundry room that guests can use?',
                exampleZh: '请问酒店有住客可用的自助洗衣房吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Where is the gym, and what are the hours?',
                meaningZh: '健身房在哪里，开放时间是几点？',
                usageNote: 'what are the hours? 是问“营业/开放时间”最地道的短句，餐厅、泳池、商店都能套用。',
                exampleEn: 'Where is the gym, and what are the hours?',
                exampleZh: '请问健身房在哪，几点到几点开放？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Where can I refill my water bottle?',
                meaningZh: '请问哪里可以接饮用水？',
                usageNote: '很多环保酒店不再放瓶装水，而是在走廊或健身房放 water station（饮水机）。',
                exampleEn: 'Is there a water station where I can refill my water bottle?',
                exampleZh: '请问有饮水机可以给水杯接水吗？',
              },
            ],
          },
          {
            title: '周边生活与交通建议',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Is there a convenience store within walking distance?',
                meaningZh: '走路范围内有便利店吗？',
                usageNote: 'within walking distance（步行可达范围内）是问周边买水、买药、找地铁的超高频地道表达。',
                exampleEn: 'Is there a convenience store or pharmacy within walking distance?',
                exampleZh: '步行范围内有便利店或药店吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could you recommend a casual place for dinner nearby?',
                meaningZh: '能推荐一家附近轻松一点的晚饭馆子吗？',
                usageNote: '加上 casual（轻松、不正式）避免前台只给你推昂贵的正式西餐厅。',
                exampleEn: 'Could you recommend a casual place for dinner nearby? Nothing too fancy.',
                exampleZh: '能推荐附近一家轻松点的晚饭馆子吗？不用太正式的。',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '早餐七点到十点在大堂餐厅供应',
            usageNote: '注意听清起止时间和餐厅位置；如果次日赶早班机，可顺势追问能否提供打包早餐。',
            variants: [
              {
                text: 'Breakfast is served from 7 to 10 a.m. in the lobby restaurant.',
                style: 'standard',
              },
              {
                text: 'We serve breakfast downstairs in the lobby from 7 to 10.',
                style: 'casual',
              },
              {
                text: 'Morning dining runs between seven and ten o clock on the ground level cafe.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '酒店目前不提供早餐，需要外出购买',
              '早餐只能送进房间，餐厅暂不开放',
              '早餐需要提前一天预约并且额外付费',
            ],
            suggestedResponses: [
              {
                en: 'Great, thank you! Do I just give them my room number?',
                zh: '太好了，谢谢！直接报房号就行吗？',
              },
              {
                en: 'Sounds good, I will head down around 8.',
                zh: '好的，我大概八点下来吃。',
              },
            ],
          },
          {
            meaningZh: '在登录页输入房间号和姓氏即可联网',
            usageNote: '酒店 Wi-Fi 常免密码而采用网页认证，注意姓氏通常要按预订时的拼音拼写输入。',
            variants: [
              {
                text: 'Just enter your room number and last name on the login page.',
                style: 'standard',
              },
              {
                text: 'Just type in your room number and last name when the portal pops up.',
                style: 'casual',
              },
              {
                text: 'Once the browser prompt opens, sign in using your suite digits and family surname.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '房间网络需要按小时收费，先去前台买券',
              'Wi-Fi 密码印在电视机背面的标签上',
              '酒店公共区域有网，但客房里没有信号',
            ],
            suggestedResponses: [
              {
                en: 'Got it, no password needed then. Thanks!',
                zh: '明白了，那就不需要密码了，谢谢！',
              },
              {
                en: 'Easy enough, thank you.',
                zh: '挺简单的，谢谢。',
              },
            ],
          },
          {
            meaningZh: '健身房在二楼，全天 24 小时开放',
            usageNote: '听到楼层和开放时间后，可确认是否需要带房卡刷门进入，或顺便问清附近有没有饮水机。',
            variants: [
              {
                text: 'The gym is on the second floor and it is open 24 hours.',
                style: 'standard',
              },
              {
                text: 'The gym is up on floor two, open around the clock.',
                style: 'casual',
              },
              {
                text: 'Our fitness center sits one level upstairs and stays accessible day and night.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '健身房晚上九点关门且周末暂停使用',
              '健身房正在翻修，暂时改到对面大楼',
              '使用健身房需要先在前台登记并额外缴费',
            ],
            suggestedResponses: [
              {
                en: 'Nice, do I just use my room key to get in?',
                zh: '真好，刷房卡就能进去吗？',
              },
              {
                en: 'Awesome, thanks for letting me know.',
                zh: '太棒了，谢谢告诉我。',
              },
            ],
          },
          {
            meaningZh: '往前走两个街区就在你右手边',
            usageNote: 'block 指两个路口之间的街区，步行通常几分钟可达；没听清方向时可以礼貌复述确认左右。',
            variants: [
              {
                text: 'It is just two blocks down on your right.',
                style: 'standard',
              },
              {
                text: 'Walk two blocks straight ahead and you will see it on the right.',
                style: 'casual',
              },
              {
                text: 'Head past a couple of intersections and look toward the right-hand sidewalk.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '走路太远了，必须打车过去才行',
              '出门左转穿过天桥再坐两站公交',
              '那家店今天休息，建议换一条街找',
            ],
            suggestedResponses: [
              {
                en: 'Two blocks down on the right—got it, thanks!',
                zh: '往前两个街区右手边——记住了，谢谢！',
              },
              {
                en: 'That is super close, thank you!',
                zh: '离得真近，谢谢您！',
              },
            ],
          },
        ],
        dialogue: {
          setting: '放好行李后你下楼到礼宾前台，询问早餐、Wi-Fi、接水与洗衣房，并顺便打听附近便利店和晚餐推荐。',
          turns: [
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, quick question—is breakfast included in my rate?',
              chinese: '你好，顺便问一下，我的房费里包含早餐吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Let me check room 812... Yes, breakfast is included! It is served from 7 to 10 a.m. in the lobby restaurant.',
              chinese: '我帮您查一下 812 房……包含的！早餐上午 7 点到 10 点在大堂餐厅供应。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Great! Also, how do I connect to the Wi-Fi? I did not see a password in the room.',
              chinese: '太好了！另外请问怎么连 Wi-Fi？我在房间里没看到密码。',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'No password needed—just connect to HarborView Guest and enter your room number and last name on the login page.',
              chinese: '不需要密码，连接 HarborView Guest 后在登录页输入房号和姓氏就行。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Got it. Where is the gym, and what are the hours? Also, where can I refill my water bottle?',
              chinese: '明白了。请问健身房在哪里，几点开放？另外哪里可以给水杯接水？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'The gym is on the second floor and it is open 24 hours. There is a filtered water station right outside the gym.',
              chinese: '健身房在二楼，24 小时开放。健身房门口正好有一台直饮水机。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Super convenient! Do you also have a self-service laundry room?',
              chinese: '太方便了！请问酒店有自助洗衣房吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Yes, right next to the gym on the second floor. The machines take contactless card payments.',
              chinese: '有的，就在二楼健身房旁边，机器支持刷卡感应支付。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Awesome. One last thing—is there a convenience store within walking distance, or could you recommend a casual place for dinner nearby?',
              chinese: '太棒了。最后问一下，步行范围内有便利店吗，或者附近有没有轻松一点的晚饭推荐？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'There is a 24-hour market just two blocks down on your right, and right across from it is a great local noodle shop.',
              chinese: '往前走两个街区右手边有家 24 小时便利店，正对面有一家很不错的本地面馆。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'That sounds perfect. Thanks so much for your help!',
              chinese: '听起来太棒了，非常感谢您的帮忙！',
            },
          ],
        },
      },
    },
    {
      title: '处理房间小问题与客房服务',
      summary: '礼貌报修空调/网络/热水问题、联系客房补充洗漱用品或枕头，以及沟通换房需求',
      sortOrder: 3,
      previewExpressions: [
        'Hi, this is room 812. The air conditioning does not seem to be working.',
        'Could housekeeping bring up two extra towels?',
        'We will send maintenance up right away.',
        'Is it possible to switch to another room?',
      ],
      communicationTask: {
        goalDescription: '用清晰的英语向前台反馈房间设备故障、请求补充客房用品，并在必要时礼貌协商换房',
        successCriteria: '先报房号再说具体问题，准确听懂维修或换房处理方案，沟通语气礼貌且有效',
      },
      material: {
        lessonOverview: '住酒店最怕遇到空调不制冷、淋浴没热水、房卡消磁或隔壁太吵。本课整理打电话给前台或客房服务时立即可用的报修、要备品与协商换房表达，并帮你听懂维修和换房回复。',
        groups: [
          {
            title: '补充日用品与客房服务',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'pattern',
                english: 'Hi, this is room 812 calling.',
                meaningZh: '你好，我是 812 房的客人。',
                usageNote: '用房间座机打给前台或客房服务时，先报房号最高效，比 I live in 812 自然得多。',
                exampleEn: 'Hi, this is room 812 calling—could I ask for a quick favor?',
                exampleZh: '你好，我是 812 房打来的，想麻烦您帮个小忙。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could housekeeping bring up some extra towels and bottled water?',
                meaningZh: '可以让客房部多送几条毛巾和瓶装水上来吗？',
                usageNote: 'housekeeping 是客房清洁部，bring up 表示“送上来”。常见备品：extra pillow（额外枕头）、toothbrushes（牙刷）、slippers（拖鞋）。',
                exampleEn: 'Could housekeeping bring up two extra towels and a toothbrush set?',
                exampleZh: '能让客房部送两条额外毛巾和一套牙刷上来吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could we skip room cleaning today?',
                meaningZh: '今天可以不用打扫房间吗？',
                usageNote: 'skip 表示跳过，有时不需要保洁进房直接这样说（或挂 Do Not Disturb 门牌）。',
                exampleEn: 'We are working from the room, so could we skip room cleaning today?',
                exampleZh: '我们今天在房间办公，可以不用打扫房间吗？',
              },
            ],
          },
          {
            title: '反馈设备故障与房卡问题',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'The air conditioning does not seem to be working properly.',
                meaningZh: '空调好像不太正常工作。',
                usageNote: '用 does not seem to be working（好像不太管用）比 It is broken 柔和礼貌，可替换为 the shower（淋浴）、the Wi-Fi、the hair dryer（吹风机）。',
                exampleEn: 'Hi, this is room 812. The air conditioning does not seem to be working properly.',
                exampleZh: '你好，我是 812 房。空调好像不太正常工作。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'My key card stopped working—could you reactivate it?',
                meaningZh: '我的房卡刷不开了，能帮我重新激活一下吗？',
                usageNote: '房卡和手机放一起很容易消磁，reactivate 是“重新激活/重新刷磁”的地道说法。',
                exampleEn: 'Excuse me, my key card stopped working—could you reactivate it for room 812?',
                exampleZh: '不好意思，我 812 房的房卡刷不开了，能帮我重新激活吗？',
              },
            ],
          },
          {
            title: '噪音投诉与礼貌请求换房',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'There is a lot of noise coming from next door.',
                meaningZh: '隔壁房间传来的声音非常大。',
                usageNote: '客观描述事实，比直接指责对方更有效；也可换为 from the hallway（走廊）或 from the street（街上）。',
                exampleEn: 'Sorry to call so late, but there is a lot of noise coming from next door.',
                exampleZh: '不好意思这么晚打电话，隔壁房间声音特别大。',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'If it cannot be fixed tonight, is it possible to switch to another room?',
                meaningZh: '如果今晚修不好的话，可以帮我换一间房吗？',
                usageNote: 'switch to another room 表示换房间，前面加上前提条件，既坚定又显得通情达理。',
                exampleEn: 'If the AC cannot be fixed tonight, is it possible to switch to another room?',
                exampleZh: '如果今晚空调修不好的话，方便换一间房吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Thank you for handling this so quickly.',
                meaningZh: '谢谢您处理得这么及时。',
                usageNote: '问题得到响应时礼貌致谢，有助于获得更积极的跟进服务。',
                exampleEn: 'Right now works for me. Thank you for handling this so quickly!',
                exampleZh: '现在过来就可以。非常感谢你们处理得这么快！',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '非常抱歉，马上派维修人员上去查看',
            usageNote: 'maintenance 指工程维修部；听到这句后可告知对方自己现在是否在房间、是否方便敲门。',
            variants: [
              {
                text: 'I am sorry about that—we will send someone from maintenance up right away.',
                style: 'standard',
              },
              {
                text: 'So sorry about that, I will have maintenance head up right now.',
                style: 'casual',
              },
              {
                text: 'Apologies for the inconvenience; an engineer is coming to inspect your unit immediately.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '维修人员已经下班了，明天上午才能处理',
              '房间设备没问题，请您自己重启总开关',
              '需要您自己下楼来前台借工具修理',
            ],
            suggestedResponses: [
              {
                en: 'Thank you, I am in the room right now.',
                zh: '谢谢，我现在就在房间里。',
              },
              {
                en: 'Appreciate it—thank you for handling this so quickly.',
                zh: '太感谢了，谢谢处理得这么快。',
              },
            ],
          },
          {
            meaningZh: '现在方便上门吗，还是希望晚一点',
            usageNote: '对方在确认维修或客房人员上门时机；在房间直接说 Right now is fine.，要出门就说明几点后再来。',
            variants: [
              {
                text: 'Is it okay if they come up now, or would you prefer a later time?',
                style: 'standard',
              },
              {
                text: 'Are you good for them to swing by now, or should we wait till later?',
                style: 'casual',
              },
              {
                text: 'Should our staff knock on your door immediately, or schedule a visit this evening instead?',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '修理期间您必须把全部行李搬出房间',
              '上门维修需要您另外支付服务费',
              '请问您明早退房前能不能修好',
            ],
            suggestedResponses: [
              {
                en: 'Right now is fine, thank you.',
                zh: '现在过来就可以，谢谢。',
              },
              {
                en: 'I am heading out soon, so after 6 p.m. would be better.',
                zh: '我马上要出门，下午六点之后更方便。',
              },
            ],
          },
          {
            meaningZh: '先查一下空房情况，几分钟后回复您',
            usageNote: 'availability 指可用空房，get back to you 表示稍后回电或回复；回应时表示在房间等电话即可。',
            variants: [
              {
                text: 'Let me check our availability and get back to you in a few minutes.',
                style: 'standard',
              },
              {
                text: 'Give me a few minutes to check what rooms are open, and I will call you back.',
                style: 'casual',
              },
              {
                text: 'Allow me to verify vacant units and phone your extension shortly.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '今晚酒店已经客满，绝对无法更换房间',
              '换房需要您重新补交一晚的全额房费',
              '您现在就可以直接搬去隔壁空房',
            ],
            suggestedResponses: [
              {
                en: 'Sure, I will wait for your call in the room.',
                zh: '好的，我在房间里等您回电。',
              },
              {
                en: 'Sounds good, thank you for checking.',
                zh: '好的，麻烦您帮忙查一下了。',
              },
            ],
          },
          {
            meaningZh: '马上安排客房部把备品送到您房间',
            usageNote: '听到客房部即将送毛巾、牙刷或新房卡上门时，礼貌道谢并告知自己是否在房内即可。',
            variants: [
              {
                text: 'I will have housekeeping bring those items up to your room shortly.',
                style: 'standard',
              },
              {
                text: 'No problem, housekeeping will drop those off at your door in a bit.',
                style: 'casual',
              },
              {
                text: 'Our attendant will deliver the extra supplies directly to your suite within minutes.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '额外毛巾和牙刷需要您自己到一楼前台领取',
              '客房部今天没有多余的备品可以提供',
              '送备品到房间每件需要额外收取费用',
            ],
            suggestedResponses: [
              {
                en: 'That would be great, thank you so much!',
                zh: '那太好了，非常感谢！',
              },
              {
                en: 'Thanks a lot, I appreciate it.',
                zh: '非常感谢，麻烦你们了。',
              },
            ],
          },
        ],
        dialogue: {
          setting: '回到房间后你发现空调吹不出冷风，而且缺少牙刷和额外毛巾，于是用座机给前台打电话报修并顺便说明如果今晚修不好希望换房。',
          turns: [
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Front desk, this is Maya speaking. How may I help you?',
              chinese: '前台您好，我是 Maya，请问有什么可以帮您？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Hi, this is room 812 calling. The air conditioning does not seem to be working properly—it only blows warm air.',
              chinese: '你好，我是 812 房打来的。空调好像不太正常工作，一直只吹热风。',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'I am so sorry about that! We will send someone from maintenance up right away to take a look.',
              chinese: '非常抱歉！我们马上派工程维修人员上去查看一下。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Thank you. Also, could housekeeping bring up two extra towels and a toothbrush set when they have a moment?',
              chinese: '谢谢。另外方便的话，能让客房部再送两条毛巾和一套牙刷上来吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Of course, I will put that request in right now. Is it okay if maintenance comes up in about ten minutes?',
              chinese: '没问题，我马上登记安排。请问维修师傅大概十分钟后上去方便吗？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Yes, right now is fine. By the way, if it cannot be fixed tonight, is it possible to switch to another room?',
              chinese: '可以的，现在就方便。顺便问一下，如果今晚修不好的话，可以帮我换一间房吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Absolutely. Let me check our availability just in case, and I will call you back once our engineer checks the unit.',
              chinese: '完全可以。我先帮您查一下空房备用，等工程师检查完空调我立刻给您回电。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Oh, one more small thing—one of our key cards stopped working. Could we reactivate it later?',
              chinese: '哦还有件小事，我们有张房卡刷不开了，晚点能重新激活一下吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'No problem at all—I can send a fresh key card up with housekeeping too.',
              chinese: '完全没问题，我让客房部顺便带一张新房卡一起送上去。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'That is super thoughtful. Thank you for handling this so quickly!',
              chinese: '太周到了。谢谢你们处理得这么及时！',
            },
          ],
        },
      },
    },
    {
      title: '延迟退房、寄存行李与退房结账',
      summary: '申请延迟退房、核对账单和押金退还、办理退房后行李寄存以及请前台帮忙叫车去机场',
      sortOrder: 4,
      previewExpressions: [
        'Would it be possible to get a late check-out?',
        'I would like to check out of room 812.',
        'Could I leave my luggage here until 5 p.m.?',
        'Could you help me call a taxi to the airport?',
      ],
      communicationTask: {
        goalDescription: '顺利完成延迟退房咨询、账单与押金确认、行李寄存以及去机场的交通衔接',
        successCriteria: '能准确沟通退房时间、核对消费明细与押金退还周期，并领好行李牌完成寄存',
      },
      material: {
        lessonOverview: '离开酒店前常常还有半天行程：想晚退一两小时、退完房要把大箱子寄存到傍晚、还要确认押金什么时候退以及怎么去机场。本课帮你一次掌握离店高频表达与前台退房回复。',
        groups: [
          {
            title: '申请延迟退房与办理退房',
            sortOrder: 1,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Would it be possible to get a late check-out until 1 p.m.?',
                meaningZh: '可以申请延迟到下午 1 点退房吗？',
                usageNote: 'late check-out 是固定说法，通常提前一晚或早上问成功率最高，部分酒店免费延迟 1 小时。',
                exampleEn: 'My flight is in the evening—would it be possible to get a late check-out until 1 p.m.?',
                exampleZh: '我航班在晚上，请问可以延迟到下午一点退房吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Hi, I would like to check out of room 812.',
                meaningZh: '你好，我要办理 812 房的退房。',
                usageNote: '退房递回房卡时直接说这句最自然。',
                exampleEn: 'Good morning! I would like to check out of room 812. Here are both key cards.',
                exampleZh: '早上好！我要办理 812 房退房，两张房卡都在这里。',
              },
            ],
          },
          {
            title: '核对账单、押金与电子收据',
            sortOrder: 2,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could I take a quick look at the bill?',
                meaningZh: '我可以先快速核对一下账单吗？',
                usageNote: '确认没有误扣迷你吧或城市税重复扣款，也可以顺便索要电子或纸质收据。',
                exampleEn: 'Before we finalize everything, could I take a quick look at the bill?',
                exampleZh: '最后结算前，我可以先快速看一眼账单吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could you email me a copy of the receipt?',
                meaningZh: '可以把电子收据发一份到我邮箱吗？',
                usageNote: '出差报销或核对押金退还时非常实用，前台通常可以直接发到预订邮箱。',
                exampleEn: 'Everything looks right—could you email me a copy of the receipt?',
                exampleZh: '账单都没问题，能把电子收据发我邮箱吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'When will the security deposit be released?',
                meaningZh: '请问押金预授权大概什么时候释放？',
                usageNote: 'security deposit 同样指入住时刷的信用卡押金，问清楚心里更有底。',
                exampleEn: 'Everything looks right. When will the security deposit be released?',
                exampleZh: '账单都没问题。请问押金预授权大概什么时候退还？',
              },
            ],
          },
          {
            title: '寄存行李与衔接机场交通',
            sortOrder: 3,
            expressions: [
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Could I store my luggage here until around 5 p.m.?',
                meaningZh: '可以把我的行李寄存在这里到下午五点左右吗？',
                usageNote: 'store my luggage 或 leave my bags here 都很地道，绝大部分酒店退房当天提供免费行李寄存。',
                exampleEn: 'I have a few hours before my flight—could I store my luggage here until 5 p.m.?',
                exampleZh: '离航班还有几个小时，能把行李寄存在这儿到下午五点吗？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'How long does it take to get to the airport by taxi?',
                meaningZh: '打车去机场大概要多久？',
                usageNote: '也可以顺便问 Could you help me call a taxi when I come back?（我回来时能帮我叫辆出租车吗？）。',
                exampleEn: 'With evening traffic, how long does it take to get to the airport by taxi?',
                exampleZh: '算上晚高峰路况，打车去机场大概要多久？',
              },
              {
                role: 'speaking',
                usageSlot: 'sentence',
                english: 'Thanks for a wonderful stay!',
                meaningZh: '谢谢你们让我住得非常愉快！',
                usageNote: '退房告别时最自然温暖的一句话。',
                exampleEn: 'Got the claim ticket—thanks for a wonderful stay!',
                exampleZh: '行李牌收好了，谢谢你们让这次入住特别愉快！',
              },
            ],
          },
        ],
        listeningIntents: [
          {
            meaningZh: '可以免费为您延迟退房到中午 12 点',
            usageNote: 'complimentary 指免费赠送；如果仍不够用，可以继续礼貌询问延长到更晚是否收费。',
            variants: [
              {
                text: 'We can offer a complimentary late check-out until noon.',
                style: 'standard',
              },
              {
                text: 'We can give you a free late check-out till twelve.',
                style: 'casual',
              },
              {
                text: 'You are welcome to stay in the room at no extra charge until 12 p.m.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '今天房态已满，必须按原定十一点退房',
              '延迟退房需要按半天房费标准加收费用',
              '您可以免费续住一晚但需要换房间',
            ],
            suggestedResponses: [
              {
                en: 'Noon works great, thank you so much!',
                zh: '中午 12 点就很好，非常感谢！',
              },
              {
                en: 'Thanks! How much would it be if we stayed until 2 p.m.?',
                zh: '谢谢！如果延到下午 2 点需要加多少钱？',
              },
            ],
          },
          {
            meaningZh: '请问有消费房间里迷你吧的东西吗',
            usageNote: '退房核账时的必问句；没消费直接清晰回答 No, nothing from the minibar. 即可避免误记账。',
            variants: [
              {
                text: 'Did you use anything from the minibar?',
                style: 'standard',
              },
              {
                text: 'Grab anything out of the minibar during your stay?',
                style: 'casual',
              },
              {
                text: 'Were any snacks or drinks taken from the in-room refrigerator?',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '您把房间里的浴袍或拖鞋带走了吗',
              '请问您房间里的冰箱是不是坏了',
              '退房时您需要把两张房卡都留在桌子上',
            ],
            suggestedResponses: [
              {
                en: 'No, nothing from the minibar.',
                zh: '没有，迷你吧里的东西都没动。',
              },
              {
                en: 'Just one bottle of sparkling water.',
                zh: '只喝了一瓶气泡水。',
              },
            ],
          },
          {
            meaningZh: '押金立刻释放，通常 3 到 5 个工作日到账',
            usageNote: 'business days 指不含周末的工作日；留好纸质或电子收据，若超过一周未退回方便凭收据联系发卡行。',
            variants: [
              {
                text: 'We release it right away, and it usually shows up in three to five business days.',
                style: 'standard',
              },
              {
                text: 'We drop the hold right now, and your bank usually clears it in 3 to 5 workdays.',
                style: 'casual',
              },
              {
                text: 'The pending authorization cancels immediately, though bank processing takes roughly one week.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '押金只能以当地现金形式当场退还',
              '押金会在一个月后的账单日统一结算',
              '因为产生了额外消费，押金无法退还',
            ],
            suggestedResponses: [
              {
                en: 'Got it, could you email me the receipt just in case?',
                zh: '明白了，保险起见能把收据发我邮箱吗？',
              },
              {
                en: 'Sounds good, thank you for letting me know.',
                zh: '好的，谢谢告诉我。',
              },
            ],
          },
          {
            meaningZh: '可以寄存，这是行李领取牌，回来时出示',
            usageNote: 'claim ticket 是取行李凭证，领到后建议立刻拍张照备份，并确认最晚取行李的时间。',
            variants: [
              {
                text: 'Sure, here is your claim ticket—just show this when you come back.',
                style: 'standard',
              },
              {
                text: 'No problem, hang on to this tag and hand it over when you pick up your bags.',
                style: 'casual',
              },
              {
                text: 'Certainly, keep this luggage stub safe and present it upon returning for pickup.',
                style: 'paraphrase',
              },
            ],
            distractorsZh: [
              '退房后不提供行李寄存，请去车站存包',
              '寄存行李每小时收费十美元且不找零',
              '行李只能寄存在前台两小时，超时会被清理',
            ],
            suggestedResponses: [
              {
                en: 'Got it, I will be back around 5 p.m. Thank you!',
                zh: '收好了，我大概下午五点回来取，谢谢！',
              },
              {
                en: 'Great, thanks for holding our bags.',
                zh: '太好了，谢谢帮我们保管行李。',
              },
            ],
          },
        ],
        dialogue: {
          setting: '退房当天中午，你在前台归还房卡、核对账单和押金退还时间、寄存两个行李箱到傍晚，并顺便打听去机场的车程。',
          turns: [
            {
              speaker: 'You',
              isLearner: true,
              english: 'Good morning! I would like to check out of room 812. Here are both key cards.',
              chinese: '早上好！我要办理 812 房的退房，两张房卡都在这里。',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Good morning! How was your stay with us? And did you use anything from the minibar?',
              chinese: '早上好！这次住得还愉快吗？请问您有消费迷你吧的物品吗？',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'It was great, thank you—and no, nothing from the minibar. Could I take a quick look at the bill?',
              chinese: '住得非常开心，谢谢——没有消费迷你吧。我可以快速核对一下账单吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Of course, here is your summary. There is zero balance due since you prepaid online.',
              chinese: '当然，这是您的明细。因为您在网上预付过了，待付余额为零。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Looks good! Could you email me the receipt, and when will the security deposit be released?',
              chinese: '看着没问题！能把电子收据发我邮箱吗，另外押金大概什么时候释放？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Sent to your email! We release the deposit right away, and it usually shows up in three to five business days.',
              chinese: '已经发到您邮箱啦！押金我们马上释放，通常 3 到 5 个工作日会恢复显示。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Perfect. My flight is tonight—could I store my luggage here until around 5 p.m.?',
              chinese: '太好了。我航班在今晚，可以把行李寄存在这里到下午 5 点左右吗？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'Of course! Just bring your bags to the bell desk—here is your claim ticket, and just show this when you come back.',
              chinese: '当然可以！行李交给礼宾台就行，这是领取牌，回来出示一下就好。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'Thank you. How long does it take to get to the airport by taxi around 5 p.m.?',
              chinese: '谢谢。下午 5 点左右打车去机场大概要多久？',
            },
            {
              speaker: 'Front Desk',
              isLearner: false,
              english: 'With rush hour traffic, I would plan for about 45 minutes. We can call a cab for you when you pick up your bags.',
              chinese: '算上晚高峰建议预留 45 分钟左右。您回来取行李时我们可以帮您叫出租车。',
            },
            {
              speaker: 'You',
              isLearner: true,
              english: 'That would be awesome. Thanks for a wonderful stay!',
              chinese: '那太棒了。谢谢你们让这次入住特别愉快！',
            },
          ],
        },
      },
    },
  ],
};
