// 夜间列车调度站游戏 - 核心逻辑

// ==================== 游戏常量和配置 ====================

const GAME_CONFIG = {
    gameDuration: 120, // 游戏总时长（秒）
    maxPlatforms: 3, // 最大站台数
    initialTasks: 3, // 初始任务数
    taskSpawnInterval: 15000, // 任务生成间隔（毫秒）
    eventInterval: 20000, // 事件触发间隔（毫秒）
    maxCarsPerPlatform: 8, // 每个站台最大车厢数
    baseScore: 100, // 基础分数
    errorPenalty: 50, // 错误扣分
    onTimeBonus: 50, // 准点奖励
};

// 车厢类型定义
const CAR_TYPES = {
    passenger: { icon: '🚃', name: '硬座', color: 'passenger', capacity: 80 },
    freight: { icon: '🚂', name: '货运', color: 'freight', capacity: 0 },
    special: { icon: '🚊', name: '特种', color: 'special', capacity: 20 },
    restaurant: { icon: '🍽️', name: '餐车', color: 'restaurant', capacity: 0 },
    sleeping: { icon: '🛏️', name: '卧铺', color: 'sleeping', capacity: 40 },
};

// 方向定义
const DIRECTIONS = [
    { id: 'north', name: '北方', icon: '⬆️' },
    { id: 'south', name: '南方', icon: '⬇️' },
    { id: 'east', name: '东方', icon: '➡️' },
    { id: 'west', name: '西方', icon: '⬅️' },
];

// ==================== 游戏状态管理 ====================

let gameState = {
    isRunning: false,
    score: 0,
    round: 1,
    timeLeft: GAME_CONFIG.gameDuration,
    onTimeCount: 0,
    errorCount: 0,
    strandedPassengers: 0,
    tasks: [],
    platforms: [
        { id: 1, status: 'idle', cars: [], task: null, timer: null, blocked: false },
        { id: 2, status: 'idle', cars: [], task: null, timer: null, blocked: false },
        { id: 3, status: 'idle', cars: [], task: null, timer: null, blocked: false },
    ],
    platformUsage: [
        { id: 1, usedTime: 0, lastUpdate: null },
        { id: 2, usedTime: 0, lastUpdate: null },
        { id: 3, usedTime: 0, lastUpdate: null },
    ],
    inventory: {},
    currentEvent: null,
    specialCarShortage: null,
    gameStartTime: null,
};

// 游戏定时器
let gameTimer = null;
let taskSpawnTimer = null;
let eventTimer = null;

// ==================== 工具函数 ====================

function getRandomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

function getRandomElement(array) {
    return array[Math.floor(Math.random() * array.length)];
}

function showToast(message, type = 'info') {
    const toast = document.getElementById('toast');
    toast.textContent = message;
    toast.className = `toast ${type} show`;
    
    setTimeout(() => {
        toast.classList.remove('show');
    }, 3000);
}

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// ==================== 本地存储 ====================

function getHighScore() {
    return parseInt(localStorage.getItem('nightTrainHighScore') || '0');
}

function setHighScore(score) {
    const currentHigh = getHighScore();
    if (score > currentHigh) {
        localStorage.setItem('nightTrainHighScore', score.toString());
        return true;
    }
    return false;
}

function updateHighScoreDisplay() {
    const highScoreElement = document.getElementById('high-score-value');
    if (highScoreElement) {
        highScoreElement.textContent = getHighScore();
    }
}

// ==================== 屏幕切换 ====================

function showScreen(screenId) {
    document.querySelectorAll('.screen').forEach(screen => {
        screen.classList.remove('active');
    });
    document.getElementById(screenId).classList.add('active');
}

// ==================== 任务系统 ====================

function generateTask() {
    const direction = getRandomElement(DIRECTIONS);
    const carTypes = Object.keys(CAR_TYPES);
    
    // 随机生成任务要求
    const minCars = getRandomInt(2, 4);
    const maxCars = getRandomInt(minCars, 6);
    
    const requirements = {
        totalCars: getRandomInt(minCars, maxCars),
        carTypes: [],
        specialRequirement: null,
    };
    
    // 随机选择需要的车厢类型
    const numTypes = getRandomInt(1, 3);
    const availableTypes = [...carTypes];
    
    for (let i = 0; i < numTypes; i++) {
        if (availableTypes.length > 0) {
            const type = getRandomElement(availableTypes);
            const count = getRandomInt(1, Math.ceil(requirements.totalCars / numTypes));
            requirements.carTypes.push({ type, count });
            availableTypes.splice(availableTypes.indexOf(type), 1);
        }
    }
    
    // 随机添加特殊要求
    if (Math.random() > 0.6) {
        const specialTypes = ['special', 'restaurant', 'sleeping'];
        requirements.specialRequirement = getRandomElement(specialTypes);
    }
    
    // 计算时间限制
    const baseTime = 30;
    const timePerCar = 5;
    const timeLimit = baseTime + (requirements.totalCars * timePerCar);
    
    const task = {
        id: Date.now() + Math.random(),
        direction: direction,
        requirements: requirements,
        timeLimit: timeLimit,
        timeRemaining: timeLimit,
        status: 'pending', // pending, assigned, completed, failed
        assignedPlatform: null,
        urgency: 'normal',
        isUrgent: Math.random() > 0.8,
        score: GAME_CONFIG.baseScore + (requirements.totalCars * 20),
    };
    
    return task;
}

function renderTask(task) {
    const taskList = document.getElementById('task-list');
    const taskCard = document.createElement('div');
    taskCard.className = `task-card ${task.isUrgent ? 'urgent' : ''} ${task.status}`;
    taskCard.dataset.taskId = task.id;
    
    let requirementsHtml = '';
    task.requirements.carTypes.forEach(req => {
        const carType = CAR_TYPES[req.type];
        requirementsHtml += `<span class="requirement-tag">${carType.icon} ${carType.name} x${req.count}</span>`;
    });
    
    if (task.requirements.specialRequirement) {
        const specialType = CAR_TYPES[task.requirements.specialRequirement];
        requirementsHtml += `<span class="requirement-tag special">必须包含: ${specialType.icon} ${specialType.name}</span>`;
    }
    
    taskCard.innerHTML = `
        <div class="task-header">
            <span class="task-direction">${task.direction.icon} ${task.direction.name}方向</span>
            <span class="task-time">${formatTime(task.timeRemaining)}</span>
        </div>
        <div class="task-details">
            需要 ${task.requirements.totalCars} 节车厢 | 奖励: ${task.score}分
        </div>
        <div class="task-requirements">
            ${requirementsHtml}
        </div>
    `;
    
    // 点击任务可以分配到空闲站台
    taskCard.addEventListener('click', () => {
        if (task.status === 'pending' && !task.assignedPlatform) {
            assignTaskToPlatform(task);
        }
    });
    
    taskList.appendChild(taskCard);
}

function updateTaskDisplay(task) {
    const taskCard = document.querySelector(`.task-card[data-task-id="${task.id}"]`);
    if (!taskCard) return;
    
    taskCard.className = `task-card ${task.isUrgent ? 'urgent' : ''} ${task.status}`;
    
    const timeElement = taskCard.querySelector('.task-time');
    if (timeElement) {
        timeElement.textContent = formatTime(task.timeRemaining);
    }
}

function removeTaskDisplay(task) {
    const taskCard = document.querySelector(`.task-card[data-task-id="${task.id}"]`);
    if (taskCard) {
        taskCard.remove();
    }
}

function assignTaskToPlatform(task) {
    // 查找空闲且未被封锁的站台
    const availablePlatform = gameState.platforms.find(p => 
        p.status === 'idle' && !p.blocked
    );
    
    if (!availablePlatform) {
        showToast('没有空闲站台可用！', 'warning');
        return;
    }
    
    // 分配任务到站台
    availablePlatform.task = task;
    availablePlatform.status = 'occupied';
    task.assignedPlatform = availablePlatform.id;
    task.status = 'assigned';
    
    // 记录站台使用开始时间
    const platformUsage = gameState.platformUsage.find(p => p.id === availablePlatform.id);
    if (platformUsage) {
        platformUsage.lastUpdate = Date.now();
    }
    
    updateTaskDisplay(task);
    updatePlatformDisplay(availablePlatform);
    showToast(`任务已分配到 ${availablePlatform.id} 号站台`, 'info');
}

function checkTaskCompletion(platform) {
    if (!platform.task) return false;
    
    const task = platform.task;
    const cars = platform.cars;
    
    // 检查车厢总数
    if (cars.length !== task.requirements.totalCars) {
        return false;
    }
    
    // 检查每种车厢类型的数量
    for (const req of task.requirements.carTypes) {
        const count = cars.filter(c => c.type === req.type).length;
        if (count < req.count) {
            return false;
        }
    }
    
    // 检查特殊要求
    if (task.requirements.specialRequirement) {
        const hasSpecial = cars.some(c => c.type === task.requirements.specialRequirement);
        if (!hasSpecial) {
            return false;
        }
    }
    
    return true;
}

// ==================== 站台系统 ====================

function updatePlatformDisplay(platform) {
    const platformElement = document.getElementById(`platform-${platform.id}`);
    const statusElement = document.getElementById(`platform-${platform.id}-status`);
    const timerElement = document.getElementById(`platform-${platform.id}-timer`);
    const departureBtn = document.getElementById(`departure-${platform.id}-btn`);
    
    if (!platformElement) return;
    
    // 更新站台状态
    if (platform.blocked) {
        platformElement.classList.add('blocked');
        statusElement.textContent = '封锁';
        statusElement.className = 'platform-status blocked';
    } else {
        platformElement.classList.remove('blocked');
        statusElement.textContent = platform.status === 'idle' ? '空闲' : '占用';
        statusElement.className = `platform-status ${platform.status === 'idle' ? 'idle' : 'occupied'}`;
    }
    
    // 更新计时器显示
    if (platform.task && platform.task.timeRemaining !== undefined) {
        timerElement.textContent = formatTime(platform.task.timeRemaining);
    } else {
        timerElement.textContent = '';
    }
    
    // 更新发车按钮状态
    if (platform.blocked || platform.status === 'idle' || !platform.task) {
        departureBtn.disabled = true;
    } else {
        const canDepart = checkTaskCompletion(platform);
        departureBtn.disabled = !canDepart;
    }
    
    // 更新车厢显示
    renderPlatformCars(platform);
}

function renderPlatformCars(platform) {
    const carsContainer = document.getElementById(`platform-${platform.id}-cars`);
    if (!carsContainer) return;
    
    carsContainer.innerHTML = '';
    
    platform.cars.forEach((car, index) => {
        const carElement = createCarElement(car, platform.id, index);
        carsContainer.appendChild(carElement);
    });
}

function createCarElement(car, platformId, index) {
    const carType = CAR_TYPES[car.type];
    const carElement = document.createElement('div');
    carElement.className = `car ${carType.color}`;
    carElement.draggable = true;
    carElement.dataset.type = car.type;
    carElement.dataset.platformId = platformId;
    carElement.dataset.index = index;
    
    carElement.innerHTML = `
        <span class="car-icon">${carType.icon}</span>
        <span class="car-type">${carType.name}</span>
    `;
    
    // 添加拖拽事件
    setupCarDragEvents(carElement, car, platformId, index);
    
    return carElement;
}

function clearPlatform(platformId) {
    const platform = gameState.platforms.find(p => p.id === platformId);
    if (!platform) return;
    
    if (platform.blocked) {
        showToast('站台已被封锁！', 'error');
        return;
    }
    
    // 清空车厢
    platform.cars = [];
    
    updatePlatformDisplay(platform);
    showToast(`已清空 ${platformId} 号站台`, 'info');
}

// ==================== 车厢系统 ====================

function initializeInventory() {
    gameState.inventory = {};
    
    // 初始化每种车厢的数量
    Object.keys(CAR_TYPES).forEach(type => {
        gameState.inventory[type] = {
            count: 10, // 初始数量
            disabled: false,
        };
    });
    
    renderInventory();
}

function renderInventory() {
    const inventoryContainer = document.getElementById('cars-inventory');
    if (!inventoryContainer) return;
    
    inventoryContainer.innerHTML = '';
    
    // 按类型分组显示
    const categories = {
        passenger: ['passenger'],
        freight: ['freight'],
        special: ['special', 'restaurant', 'sleeping'],
    };
    
    Object.entries(categories).forEach(([categoryName, types]) => {
        const categoryElement = document.createElement('div');
        categoryElement.className = 'car-category';
        
        const categoryTitle = document.createElement('div');
        categoryTitle.className = 'category-title';
        categoryTitle.textContent = getCategoryName(categoryName);
        categoryElement.appendChild(categoryTitle);
        
        const carsElement = document.createElement('div');
        carsElement.className = 'category-cars';
        
        types.forEach(type => {
            const carType = CAR_TYPES[type];
            const inventory = gameState.inventory[type];
            
            // 显示可用数量
            for (let i = 0; i < Math.min(inventory.count, 3); i++) {
                const carElement = document.createElement('div');
                carElement.className = `inventory-car ${carType.color} ${inventory.disabled ? 'disabled' : ''}`;
                carElement.draggable = !inventory.disabled;
                carElement.dataset.type = type;
                carElement.dataset.fromInventory = 'true';
                
                carElement.innerHTML = `
                    <span class="car-icon">${carType.icon}</span>
                    <span class="car-type">${carType.name}</span>
                `;
                
                if (!inventory.disabled) {
                    setupInventoryCarDragEvents(carElement, type);
                }
                
                carsElement.appendChild(carElement);
            }
            
            // 显示剩余数量
            if (inventory.count > 3) {
                const moreElement = document.createElement('div');
                moreElement.className = 'inventory-car';
                moreElement.style.background = 'rgba(100, 181, 246, 0.2)';
                moreElement.style.border = '1px dashed rgba(100, 181, 246, 0.5)';
                moreElement.innerHTML = `<span class="car-type">+${inventory.count - 3}</span>`;
                carsElement.appendChild(moreElement);
            }
        });
        
        categoryElement.appendChild(carsElement);
        inventoryContainer.appendChild(categoryElement);
    });
}

function getCategoryName(category) {
    const names = {
        passenger: '客运车厢',
        freight: '货运车厢',
        special: '特殊车厢',
    };
    return names[category] || '其他';
}

function addCarToPlatform(platformId, carType) {
    const platform = gameState.platforms.find(p => p.id === platformId);
    if (!platform) return false;
    
    if (platform.blocked) {
        showToast('站台已被封锁！', 'error');
        return false;
    }
    
    if (platform.status === 'idle') {
        showToast('请先分配任务到站台！', 'warning');
        return false;
    }
    
    // 检查车厢数量限制
    if (platform.cars.length >= GAME_CONFIG.maxCarsPerPlatform) {
        showToast('站台车厢已满！', 'warning');
        return false;
    }
    
    // 检查库存
    const inventory = gameState.inventory[carType];
    if (!inventory || inventory.count <= 0 || inventory.disabled) {
        showToast('该类型车厢短缺！', 'error');
        return false;
    }
    
    // 添加车厢到站台
    platform.cars.push({ type: carType, id: Date.now() + Math.random() });
    inventory.count--;
    
    updatePlatformDisplay(platform);
    renderInventory();
    
    return true;
}

function removeCarFromPlatform(platformId, index) {
    const platform = gameState.platforms.find(p => p.id === platformId);
    if (!platform || index < 0 || index >= platform.cars.length) return false;
    
    const car = platform.cars[index];
    const inventory = gameState.inventory[car.type];
    
    if (inventory) {
        inventory.count++;
    }
    
    platform.cars.splice(index, 1);
    
    updatePlatformDisplay(platform);
    renderInventory();
    
    return true;
}

// ==================== 拖拽系统 ====================

let draggedItem = null;

function setupCarDragEvents(carElement, car, platformId, index) {
    carElement.addEventListener('dragstart', (e) => {
        draggedItem = {
            type: 'platform-car',
            platformId: platformId,
            index: index,
            carType: car.type,
        };
        carElement.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    });
    
    carElement.addEventListener('dragend', () => {
        carElement.classList.remove('dragging');
        draggedItem = null;
    });
}

function setupInventoryCarDragEvents(carElement, carType) {
    carElement.addEventListener('dragstart', (e) => {
        draggedItem = {
            type: 'inventory-car',
            carType: carType,
        };
        carElement.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
    });
    
    carElement.addEventListener('dragend', () => {
        carElement.classList.remove('dragging');
        draggedItem = null;
    });
}

function setupPlatformDragEvents() {
    // 为每个站台轨道设置拖放事件
    for (let i = 1; i <= GAME_CONFIG.maxPlatforms; i++) {
        const trackElement = document.getElementById(`platform-${i}-track`);
        if (!trackElement) continue;
        
        trackElement.addEventListener('dragover', (e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            trackElement.classList.add('drag-over');
        });
        
        trackElement.addEventListener('dragleave', () => {
            trackElement.classList.remove('drag-over');
        });
        
        trackElement.addEventListener('drop', (e) => {
            e.preventDefault();
            trackElement.classList.remove('drag-over');
            
            if (!draggedItem) return;
            
            if (draggedItem.type === 'inventory-car') {
                // 从库存拖到站台
                addCarToPlatform(i, draggedItem.carType);
            } else if (draggedItem.type === 'platform-car') {
                // 交换或移动车厢
                if (draggedItem.platformId !== i) {
                    // 移动到其他站台
                    const sourcePlatform = gameState.platforms.find(p => p.id === draggedItem.platformId);
                    const targetPlatform = gameState.platforms.find(p => p.id === i);
                    
                    if (sourcePlatform && targetPlatform && 
                        !targetPlatform.blocked && 
                        targetPlatform.cars.length < GAME_CONFIG.maxCarsPerPlatform) {
                        
                        const car = sourcePlatform.cars[draggedItem.index];
                        targetPlatform.cars.push(car);
                        sourcePlatform.cars.splice(draggedItem.index, 1);
                        
                        updatePlatformDisplay(sourcePlatform);
                        updatePlatformDisplay(targetPlatform);
                    }
                }
            }
        });
    }
}

// ==================== 发车系统 ====================

function departTrain(platformId) {
    const platform = gameState.platforms.find(p => p.id === platformId);
    if (!platform || !platform.task) return;
    
    if (platform.blocked) {
        showToast('站台已被封锁！', 'error');
        return;
    }
    
    const task = platform.task;
    const isCorrect = checkTaskCompletion(platform);
    
    if (!isCorrect) {
        // 编组错误
        gameState.errorCount++;
        gameState.score -= GAME_CONFIG.errorPenalty;
        
        // 计算滞留乘客
        let passengers = 0;
        platform.cars.forEach(car => {
            const carType = CAR_TYPES[car.type];
            passengers += carType.capacity;
        });
        gameState.strandedPassengers += passengers;
        
        showToast(`编组错误！扣除 ${GAME_CONFIG.errorPenalty} 分`, 'error');
        updateStatsDisplay();
        
        return;
    }
    
    // 正确发车
    let earnedScore = task.score;
    
    // 检查是否准点
    const isOnTime = task.timeRemaining > 0;
    if (isOnTime) {
        earnedScore += GAME_CONFIG.onTimeBonus;
        gameState.onTimeCount++;
    }
    
    gameState.score += earnedScore;
    
    // 标记任务完成
    task.status = 'completed';
    
    // 更新站台使用时间
    const platformUsage = gameState.platformUsage.find(p => p.id === platformId);
    if (platformUsage && platformUsage.lastUpdate) {
        platformUsage.usedTime += (Date.now() - platformUsage.lastUpdate) / 1000;
        platformUsage.lastUpdate = null;
    }
    
    // 重置站台
    platform.cars = [];
    platform.task = null;
    platform.status = 'idle';
    
    removeTaskDisplay(task);
    updatePlatformDisplay(platform);
    updateStatsDisplay();
    
    const message = isOnTime 
        ? `发车成功！获得 ${earnedScore} 分（准点奖励 +${GAME_CONFIG.onTimeBonus}）` 
        : `发车成功！获得 ${earnedScore} 分（已晚点）`;
    
    showToast(message, 'success');
}

// ==================== 动态事件系统 ====================

function triggerRandomEvent() {
    const eventTypes = ['delay', 'platform_block', 'car_shortage', 'express_task'];
    const eventType = getRandomElement(eventTypes);
    
    switch (eventType) {
        case 'delay':
            triggerDelayEvent();
            break;
        case 'platform_block':
            triggerPlatformBlockEvent();
            break;
        case 'car_shortage':
            triggerCarShortageEvent();
            break;
        case 'express_task':
            triggerExpressTaskEvent();
            break;
    }
}

function triggerDelayEvent() {
    // 随机选择一个有任务的站台增加时间压力
    const occupiedPlatforms = gameState.platforms.filter(p => p.task && p.task.timeRemaining > 10);
    if (occupiedPlatforms.length === 0) return;
    
    const platform = getRandomElement(occupiedPlatforms);
    const reduction = getRandomInt(5, 15);
    platform.task.timeRemaining = Math.max(5, platform.task.timeRemaining - reduction);
    platform.task.isUrgent = true;
    
    updateTaskDisplay(platform.task);
    updatePlatformDisplay(platform);
    
    gameState.currentEvent = { type: 'delay', platformId: platform.id };
    
    const notification = document.getElementById('event-notification');
    notification.textContent = `⚠️ ${platform.id} 号站台列车晚点！`;
    notification.classList.add('active');
    
    showToast(`⚠️ ${platform.id} 号站台时间紧迫！减少 ${reduction} 秒`, 'warning');
    
    setTimeout(() => {
        notification.classList.remove('active');
        gameState.currentEvent = null;
    }, 5000);
}

function triggerPlatformBlockEvent() {
    // 随机选择一个空闲站台封锁
    const idlePlatforms = gameState.platforms.filter(p => p.status === 'idle' && !p.blocked);
    if (idlePlatforms.length === 0) return;
    
    const platform = getRandomElement(idlePlatforms);
    platform.blocked = true;
    
    updatePlatformDisplay(platform);
    
    gameState.currentEvent = { type: 'platform_block', platformId: platform.id };
    
    const notification = document.getElementById('event-notification');
    notification.textContent = `🚫 ${platform.id} 号站台封锁！`;
    notification.classList.add('active');
    
    showToast(`🚫 ${platform.id} 号站台临时封锁！`, 'warning');
    
    // 封锁持续15-25秒
    const blockDuration = getRandomInt(15000, 25000);
    setTimeout(() => {
        platform.blocked = false;
        updatePlatformDisplay(platform);
        notification.classList.remove('active');
        gameState.currentEvent = null;
        showToast(`✅ ${platform.id} 号站台恢复使用`, 'info');
    }, blockDuration);
}

function triggerCarShortageEvent() {
    // 随机选择一种车厢短缺
    const carTypes = Object.keys(CAR_TYPES);
    const shortageType = getRandomElement(carTypes);
    
    gameState.inventory[shortageType].disabled = true;
    gameState.specialCarShortage = shortageType;
    
    renderInventory();
    
    gameState.currentEvent = { type: 'car_shortage', carType: shortageType };
    
    const carTypeInfo = CAR_TYPES[shortageType];
    const notification = document.getElementById('event-notification');
    notification.textContent = `⚠️ ${carTypeInfo.name}车厢短缺！`;
    notification.classList.add('active');
    
    showToast(`⚠️ ${carTypeInfo.name}车厢临时短缺！`, 'warning');
    
    // 短缺持续10-20秒
    const shortageDuration = getRandomInt(10000, 20000);
    setTimeout(() => {
        gameState.inventory[shortageType].disabled = false;
        gameState.specialCarShortage = null;
        renderInventory();
        notification.classList.remove('active');
        gameState.currentEvent = null;
        showToast(`✅ ${carTypeInfo.name}车厢供应恢复`, 'info');
    }, shortageDuration);
}

function triggerExpressTaskEvent() {
    // 添加一个紧急任务
    const task = generateTask();
    task.isUrgent = true;
    task.timeLimit = Math.max(20, task.timeLimit - 10);
    task.timeRemaining = task.timeLimit;
    task.score += 50; // 紧急任务奖励更高
    
    gameState.tasks.push(task);
    renderTask(task);
    
    gameState.currentEvent = { type: 'express_task', taskId: task.id };
    
    const notification = document.getElementById('event-notification');
    notification.textContent = `📋 紧急任务到达！`;
    notification.classList.add('active');
    
    showToast('📋 收到紧急调度任务！', 'warning');
    
    setTimeout(() => {
        notification.classList.remove('active');
        gameState.currentEvent = null;
    }, 5000);
}

// ==================== 游戏计时器 ====================

function updateGameTimer() {
    if (!gameState.isRunning) return;
    
    gameState.timeLeft--;
    updateTimerDisplay();
    
    // 更新所有任务的倒计时
    gameState.platforms.forEach(platform => {
        if (platform.task && platform.task.status === 'assigned') {
            platform.task.timeRemaining--;
            
            if (platform.task.timeRemaining <= 0) {
                // 任务超时
                failTask(platform);
            } else {
                updateTaskDisplay(platform.task);
                updatePlatformDisplay(platform);
            }
        }
    });
    
    // 检查游戏结束
    if (gameState.timeLeft <= 0) {
        endGame();
    }
}

function failTask(platform) {
    if (!platform.task) return;
    
    const task = platform.task;
    task.status = 'failed';
    
    gameState.errorCount++;
    gameState.score -= Math.floor(task.score / 2);
    
    // 计算滞留乘客
    let passengers = 0;
    if (task.requirements.carTypes) {
        task.requirements.carTypes.forEach(req => {
            const carType = CAR_TYPES[req.type];
            passengers += carType.capacity * req.count;
        });
    }
    gameState.strandedPassengers += passengers;
    
    updateTaskDisplay(task);
    updateStatsDisplay();
    
    showToast(`任务失败！${task.direction.name}方向列车未准时发车`, 'error');
    
    // 重置站台（保留车厢，允许玩家继续编组）
    platform.task = null;
    platform.status = 'idle';
    platform.cars = [];
    
    updatePlatformDisplay(platform);
}

function updateTimerDisplay() {
    const timerElement = document.getElementById('timer-value');
    if (timerElement) {
        timerElement.textContent = gameState.timeLeft;
        
        if (gameState.timeLeft <= 10) {
            timerElement.classList.add('warning');
        } else {
            timerElement.classList.remove('warning');
        }
    }
}

function updateStatsDisplay() {
    document.getElementById('score-value').textContent = gameState.score;
    document.getElementById('round-value').textContent = gameState.round;
    document.getElementById('on-time-count').textContent = gameState.onTimeCount;
    document.getElementById('error-count').textContent = gameState.errorCount;
    document.getElementById('stranded-passengers').textContent = gameState.strandedPassengers;
    
    // 计算站台利用率
    const totalTime = (Date.now() - gameState.gameStartTime) / 1000;
    if (totalTime > 0) {
        let totalUsedTime = 0;
        gameState.platformUsage.forEach(p => {
            if (p.lastUpdate) {
                // 加上当前正在使用的时间
                p.usedTime += (Date.now() - p.lastUpdate) / 1000;
                p.lastUpdate = Date.now();
            }
            totalUsedTime += p.usedTime;
        });
        
        const utilization = Math.min(100, Math.round((totalUsedTime / (totalTime * GAME_CONFIG.maxPlatforms)) * 100));
        document.getElementById('platform-utilization').textContent = `${utilization}%`;
    }
}

// ==================== 游戏流程控制 ====================

function startGame() {
    // 重置游戏状态
    gameState = {
        isRunning: true,
        score: 0,
        round: 1,
        timeLeft: GAME_CONFIG.gameDuration,
        onTimeCount: 0,
        errorCount: 0,
        strandedPassengers: 0,
        tasks: [],
        platforms: [
            { id: 1, status: 'idle', cars: [], task: null, timer: null, blocked: false },
            { id: 2, status: 'idle', cars: [], task: null, timer: null, blocked: false },
            { id: 3, status: 'idle', cars: [], task: null, timer: null, blocked: false },
        ],
        platformUsage: [
            { id: 1, usedTime: 0, lastUpdate: null },
            { id: 2, usedTime: 0, lastUpdate: null },
            { id: 3, usedTime: 0, lastUpdate: null },
        ],
        inventory: {},
        currentEvent: null,
        specialCarShortage: null,
        gameStartTime: Date.now(),
    };
    
    // 清空任务列表
    document.getElementById('task-list').innerHTML = '';
    
    // 初始化库存
    initializeInventory();
    
    // 生成初始任务
    for (let i = 0; i < GAME_CONFIG.initialTasks; i++) {
        const task = generateTask();
        gameState.tasks.push(task);
        renderTask(task);
    }
    
    // 更新显示
    gameState.platforms.forEach(platform => updatePlatformDisplay(platform));
    updateTimerDisplay();
    updateStatsDisplay();
    
    // 切换到游戏界面
    showScreen('game-screen');
    
    // 启动游戏计时器
    gameTimer = setInterval(updateGameTimer, 1000);
    
    // 启动任务生成计时器
    taskSpawnTimer = setInterval(() => {
        if (gameState.isRunning && gameState.tasks.length < 8) {
            const task = generateTask();
            gameState.tasks.push(task);
            renderTask(task);
        }
    }, GAME_CONFIG.taskSpawnInterval);
    
    // 启动事件计时器
    eventTimer = setInterval(() => {
        if (gameState.isRunning && Math.random() > 0.5) {
            triggerRandomEvent();
        }
    }, GAME_CONFIG.eventInterval);
    
    // 设置拖拽事件
    setupPlatformDragEvents();
    
    showToast('游戏开始！编组列车，准时发车！', 'info');
}

function endGame() {
    gameState.isRunning = false;
    
    // 清理定时器
    if (gameTimer) clearInterval(gameTimer);
    if (taskSpawnTimer) clearInterval(taskSpawnTimer);
    if (eventTimer) clearInterval(eventTimer);
    
    // 计算未完成任务的滞留乘客
    gameState.platforms.forEach(platform => {
        if (platform.task && platform.task.status === 'assigned') {
            let passengers = 0;
            if (platform.task.requirements.carTypes) {
                platform.task.requirements.carTypes.forEach(req => {
                    const carType = CAR_TYPES[req.type];
                    passengers += carType.capacity * req.count;
                });
            }
            gameState.strandedPassengers += passengers;
        }
    });
    
    // 计算最终统计
    const totalTasks = gameState.onTimeCount + gameState.errorCount;
    const punctuality = totalTasks > 0 
        ? Math.round((gameState.onTimeCount / totalTasks) * 100) 
        : 0;
    
    // 计算站台利用率
    const totalGameTime = GAME_CONFIG.gameDuration;
    let totalUsedTime = 0;
    gameState.platformUsage.forEach(p => {
        if (p.lastUpdate) {
            p.usedTime += (Date.now() - p.lastUpdate) / 1000;
        }
        totalUsedTime += p.usedTime;
    });
    const overallUtilization = Math.min(100, Math.round((totalUsedTime / (totalGameTime * GAME_CONFIG.maxPlatforms)) * 100));
    
    // 检查是否是新纪录
    const isNewRecord = setHighScore(gameState.score);
    
    // 显示结算界面
    showScreen('result-screen');
    
    // 更新结算信息
    document.getElementById('final-score').textContent = gameState.score;
    document.getElementById('final-punctuality').textContent = `${punctuality}%`;
    document.getElementById('final-errors').textContent = gameState.errorCount;
    document.getElementById('final-stranded').textContent = gameState.strandedPassengers;
    
    // 更新各站台利用情况
    const utilizationDetails = document.getElementById('platform-utilization-details');
    utilizationDetails.innerHTML = '';
    
    gameState.platformUsage.forEach(p => {
        const utilPercent = Math.min(100, Math.round((p.usedTime / totalGameTime) * 100));
        
        const itemElement = document.createElement('div');
        itemElement.className = 'platform-util-item';
        itemElement.innerHTML = `
            <div class="platform-util-label">${p.id} 号站台</div>
            <div class="platform-util-bar">
                <div class="platform-util-fill" style="width: ${utilPercent}%"></div>
            </div>
            <div class="platform-util-value">${utilPercent}%</div>
        `;
        utilizationDetails.appendChild(itemElement);
    });
    
    // 显示新纪录
    const newRecordElement = document.getElementById('new-record');
    if (isNewRecord) {
        newRecordElement.style.display = 'block';
    } else {
        newRecordElement.style.display = 'none';
    }
}

function restartGame() {
    startGame();
}

function backToMenu() {
    // 更新主菜单的最高分显示
    updateHighScoreDisplay();
    showScreen('start-screen');
}

// ==================== 事件绑定 ====================

document.addEventListener('DOMContentLoaded', () => {
    // 更新最高分显示
    updateHighScoreDisplay();
    
    // 开始按钮
    const startButton = document.getElementById('start-button');
    if (startButton) {
        startButton.addEventListener('click', startGame);
    }
    
    // 重新开始按钮
    const restartButton = document.getElementById('restart-button');
    if (restartButton) {
        restartButton.addEventListener('click', restartGame);
    }
    
    // 返回主菜单按钮
    const backToMenuButton = document.getElementById('back-to-menu-button');
    if (backToMenuButton) {
        backToMenuButton.addEventListener('click', backToMenu);
    }
    
    // 站台按钮
    for (let i = 1; i <= GAME_CONFIG.maxPlatforms; i++) {
        const departureBtn = document.getElementById(`departure-${i}-btn`);
        const clearBtn = document.getElementById(`clear-${i}-btn`);
        
        if (departureBtn) {
            departureBtn.addEventListener('click', () => departTrain(i));
        }
        
        if (clearBtn) {
            clearBtn.addEventListener('click', () => clearPlatform(i));
        }
    }
});