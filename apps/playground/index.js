import { createCard } from '../../packages/viewer/card.js';

const examples = [
  `@startuml
left to right direction
skinparam shadowing false
actor "学生" as Student
actor "教师" as Teacher
rectangle "学生管理系统" {
  usecase "查看课程" as Course
  usecase "查询成绩" as Score
  usecase "录入成绩" as Input
  usecase "登录" as Login
}
Student -- Course
Student -- Score
Teacher -- Input
Score ..> Login : <<include>>
Input ..> Login : <<include>>
@enduml`,
  `@startuml
用户 -> 商店 : 提交订单
商店 -> 支付服务 : 请求支付
支付服务 --> 商店 : 支付成功
商店 --> 用户 : 已确认
@enduml`,
  `@startuml
class 订单 {
  订单号 : String
  计算总价()
}
class 商品 {
  名称 : String
  单价 : Decimal
}
订单 "1" *-- "1..*" 商品
@enduml`,
];

const source = document.querySelector('#source');
const example = document.querySelector('#example');
const status = document.querySelector('#status');
let card;

async function draw() {
  card?.remove();
  status.hidden = true;
  const text = source.value.trim();
  const current = createCard(status, text, draw);
  card = current;
  try {
    const { png } = await PlantUmlAuto.renderDiagram(text);
    await current.show(png);
  } catch (error) {
    if (current === card) current.fail(error.message);
  }
}

function loadExample() {
  source.value = examples[example.selectedIndex];
  draw();
}

example.addEventListener('change', loadExample);
document.querySelector('#draw').addEventListener('click', draw);
source.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
    event.preventDefault();
    draw();
  }
});
loadExample();
